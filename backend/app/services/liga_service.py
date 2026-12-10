import html
import logging
from typing import Optional

from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.liga import League, LeagueMatch, LeaguePlayer, LeagueTeam

logger = logging.getLogger(__name__)


def generate_round_robin_schedule(team_ids: list[int]) -> list[tuple[int, int, int]]:
    """
    Berilgan jamoalar ID ro'yxatidan avtomatik 1-davra (round-robin) taqvimi tuzadi.
    Qaytaradi: [(round_number, home_team_id, away_team_id), ...]
    """
    teams = list(team_ids)
    if len(teams) < 2:
        return []
    if len(teams) % 2 == 1:
        teams.append(-1)  # Bye

    n = len(teams)
    rounds: list[tuple[int, int, int]] = []
    rotating = teams[1:]

    for round_idx in range(1, n):
        round_teams = [teams[0]] + rotating
        for i in range(n // 2):
            t1 = round_teams[i]
            t2 = round_teams[n - 1 - i]
            if t1 == -1 or t2 == -1:
                continue
            if round_idx % 2 == 0:
                rounds.append((round_idx, t2, t1))
            else:
                rounds.append((round_idx, t1, t2))
        rotating = [rotating[-1]] + rotating[:-1]

    return rounds


async def recalculate_league_standings(db: AsyncSession, league_id: int) -> list[LeagueTeam]:
    teams_res = await db.execute(
        select(LeagueTeam).where(LeagueTeam.league_id == league_id)
    )
    teams = {t.id: t for t in teams_res.scalars().all()}
    for t in teams.values():
        t.played = 0
        t.won = 0
        t.drawn = 0
        t.lost = 0
        t.goals_for = 0
        t.goals_against = 0
        t.points = 0

    matches_res = await db.execute(
        select(LeagueMatch).where(
            LeagueMatch.league_id == league_id,
            LeagueMatch.status == "finished",
        )
    )
    for m in matches_res.scalars().all():
        if m.home_score is None or m.away_score is None:
            continue
        home = teams.get(m.home_team_id)
        away = teams.get(m.away_team_id)
        if not home or not away:
            continue
        home.played += 1
        away.played += 1
        home.goals_for += m.home_score
        home.goals_against += m.away_score
        away.goals_for += m.away_score
        away.goals_against += m.home_score

        if m.home_score > m.away_score:
            home.won += 1
            home.points += 3
            away.lost += 1
        elif m.home_score < m.away_score:
            away.won += 1
            away.points += 3
            home.lost += 1
        else:
            home.drawn += 1
            away.drawn += 1
            home.points += 1
            away.points += 1

    await db.commit()
    ordered = sorted(
        teams.values(),
        key=lambda t: (t.points, t.goals_for - t.goals_against, t.goals_for),
        reverse=True,
    )
    return ordered


async def post_league_standings_to_channel(
    db: AsyncSession,
    league: League,
    last_match: Optional[LeagueMatch] = None,
) -> bool:
    if not league.channel_id:
        return False
    token = settings.BOT_TOKEN
    if not token or "DEV_BOT_TOKEN" in token or "REPLACE_WITH_REAL" in token:
        return False

    standings = await recalculate_league_standings(db, league.id)
    team_names = {t.id: t.name for t in standings}

    players_res = await db.execute(
        select(LeaguePlayer)
        .join(LeagueTeam, LeaguePlayer.team_id == LeagueTeam.id)
        .where(LeagueTeam.league_id == league.id, LeaguePlayer.goals > 0)
        .order_by(LeaguePlayer.goals.desc())
        .limit(5)
    )
    top_scorers = players_res.scalars().all()

    lines = [f"🏆 <b>{html.escape(league.name)} ({html.escape(league.season)})</b>"]
    if last_match and last_match.home_score is not None and last_match.away_score is not None:
        h_name = team_names.get(last_match.home_team_id, "Jamoa A")
        a_name = team_names.get(last_match.away_team_id, "Jamoa B")
        lines.append(
            f"\n⚽ Natija ({last_match.round_number}-tur): <b>{html.escape(h_name)} {last_match.home_score}:{last_match.away_score} {html.escape(a_name)}</b>"
        )

    lines.append("\n<b>Turnir jadvali:</b>")
    lines.append("<pre>#  Jamoa             O  G  T/F   Ochk")
    for idx, t in enumerate(standings, start=1):
        gd = t.goals_for - t.goals_against
        gd_str = f"+{gd}" if gd > 0 else str(gd)
        name_short = t.name[:16].ljust(16)
        lines.append(f"{str(idx).rjust(2)} {name_short} {str(t.played).rjust(2)} {str(t.won).rjust(2)} {gd_str.rjust(4)} {str(t.points).rjust(4)}")
    lines.append("</pre>")

    if top_scorers:
        lines.append("\n🥇 <b>To'purarlar:</b>")
        for idx, p in enumerate(top_scorers, start=1):
            t_name = team_names.get(p.team_id, "")
            lines.append(f"{idx}. {html.escape(p.full_name)} ({html.escape(t_name)}) — <b>{p.goals} gol</b>")

    bot = Bot(token=token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    try:
        await bot.send_message(chat_id=league.channel_id, text="\n".join(lines))
        return True
    except Exception as exc:
        logger.warning("Liga jadvalini kanalga yuborishda xatolik: %s", exc)
        return False
    finally:
        await bot.session.close()
