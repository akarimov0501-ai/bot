from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.session import get_db
from app.models.core import User
from app.models.liga import League, LeagueMatch, LeaguePlayer, LeagueTeam
from app.schemas.liga import (
    LeagueCreateIn,
    LeagueOut,
    MatchOut,
    MatchResultIn,
    PlayerCreateIn,
    PlayerOut,
    TeamCreateIn,
    TeamOut,
)
from app.services.liga_service import (
    generate_round_robin_schedule,
    post_league_standings_to_channel,
    recalculate_league_standings,
)

router = APIRouter(prefix="/liga", tags=["Modul D: Futbol Ligalari"])


async def _get_owned_league(db: AsyncSession, league_id: int, user: User) -> League:
    res = await db.execute(select(League).where(League.id == league_id))
    league = res.scalar_one_or_none()
    if league is None:
        raise HTTPException(status_code=404, detail="Liga topilmadi")
    if league.owner_id != user.id:
        raise HTTPException(status_code=403, detail="Siz bu liganing tashkilotchisi emassiz")
    return league


@router.get("/leagues", response_model=list[LeagueOut])
async def list_leagues(db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(League).order_by(League.created_at.desc()))
    return list(res.scalars().all())


@router.post("/leagues", response_model=LeagueOut, status_code=status.HTTP_201_CREATED)
async def create_league(
    payload: LeagueCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    league = League(
        owner_id=user.id,
        name=payload.name.strip(),
        season=payload.season.strip(),
        region=payload.region,
        channel_id=payload.channel_id,
    )
    db.add(league)
    await db.commit()
    await db.refresh(league)
    return league


@router.get("/leagues/{league_id}")
async def get_league_detail(league_id: int, db: AsyncSession = Depends(get_db)) -> dict:
    res = await db.execute(select(League).where(League.id == league_id))
    league = res.scalar_one_or_none()
    if league is None:
        raise HTTPException(status_code=404, detail="Liga topilmadi")

    standings = await recalculate_league_standings(db, league_id)
    matches_res = await db.execute(
        select(LeagueMatch)
        .where(LeagueMatch.league_id == league_id)
        .order_by(LeagueMatch.round_number, LeagueMatch.id)
    )
    players_res = await db.execute(
        select(LeaguePlayer)
        .join(LeagueTeam, LeaguePlayer.team_id == LeagueTeam.id)
        .where(LeagueTeam.league_id == league_id)
        .order_by(LeaguePlayer.goals.desc(), LeaguePlayer.full_name)
    )

    return {
        "league": LeagueOut.model_validate(league),
        "standings": [TeamOut.model_validate(t) for t in standings],
        "matches": [MatchOut.model_validate(m) for m in matches_res.scalars().all()],
        "players": [PlayerOut.model_validate(p) for p in players_res.scalars().all()],
    }


@router.post(
    "/leagues/{league_id}/teams",
    response_model=TeamOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_team(
    league_id: int,
    payload: TeamCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _get_owned_league(db, league_id, user)
    team = LeagueTeam(league_id=league_id, name=payload.name.strip(), logo_url=payload.logo_url)
    db.add(team)
    await db.commit()
    await db.refresh(team)
    return team


@router.post(
    "/leagues/{league_id}/players",
    response_model=PlayerOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_player(
    league_id: int,
    payload: PlayerCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _get_owned_league(db, league_id, user)
    team_res = await db.execute(
        select(LeagueTeam).where(
            LeagueTeam.id == payload.team_id, LeagueTeam.league_id == league_id
        )
    )
    if team_res.scalar_one_or_none() is None:
        raise HTTPException(status_code=400, detail="Jamoa bu ligaga tegishli emas")

    player = LeaguePlayer(
        team_id=payload.team_id,
        full_name=payload.full_name.strip(),
        shirt_number=payload.shirt_number,
    )
    db.add(player)
    await db.commit()
    await db.refresh(player)
    return player


@router.post("/leagues/{league_id}/generate-draw", response_model=list[MatchOut])
async def generate_draw(
    league_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    league = await _get_owned_league(db, league_id, user)
    teams_res = await db.execute(select(LeagueTeam).where(LeagueTeam.league_id == league_id))
    teams = list(teams_res.scalars().all())
    if len(teams) < 2:
        raise HTTPException(status_code=400, detail="Qur'a uchun kamida 2 ta jamoa kerak")

    await db.execute(delete(LeagueMatch).where(LeagueMatch.league_id == league_id))

    schedule = generate_round_robin_schedule([t.id for t in teams])
    created: list[LeagueMatch] = []
    for round_num, home_id, away_id in schedule:
        m = LeagueMatch(
            league_id=league_id,
            round_number=round_num,
            home_team_id=home_id,
            away_team_id=away_id,
            status="scheduled",
        )
        db.add(m)
        created.append(m)

    league.status = "active"
    await db.commit()
    for m in created:
        await db.refresh(m)
    return created


@router.post("/matches/{match_id}/result", response_model=MatchOut)
async def submit_match_result(
    match_id: int,
    payload: MatchResultIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    m_res = await db.execute(select(LeagueMatch).where(LeagueMatch.id == match_id))
    match = m_res.scalar_one_or_none()
    if match is None:
        raise HTTPException(status_code=404, detail="O'yin topilmadi")

    league = await _get_owned_league(db, match.league_id, user)

    match.home_score = payload.home_score
    match.away_score = payload.away_score
    match.status = "finished"
    match.scorers_json = payload.scorers

    for entry in payload.scorers:
        player_id = entry.get("player_id")
        goals = int(entry.get("goals", 0))
        if player_id and goals > 0:
            p_res = await db.execute(select(LeaguePlayer).where(LeaguePlayer.id == player_id))
            player = p_res.scalar_one_or_none()
            if player:
                player.goals += goals

    await db.commit()
    await db.refresh(match)

    await post_league_standings_to_channel(db, league, last_match=match)
    return match
