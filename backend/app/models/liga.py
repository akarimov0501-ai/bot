from datetime import datetime
from typing import Any, Optional

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, JSONBType, PKBigInt, utcnow


class League(Base):
    __tablename__ = "leagues"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    season: Mapped[str] = mapped_column(String(64), default="2026")
    region: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    channel_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="draft")  # draft | active | finished
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    teams: Mapped[list["LeagueTeam"]] = relationship(
        back_populates="league", cascade="all, delete-orphan"
    )
    matches: Mapped[list["LeagueMatch"]] = relationship(
        back_populates="league", cascade="all, delete-orphan", order_by="LeagueMatch.round_number"
    )


class LeagueTeam(Base):
    __tablename__ = "league_teams"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    league_id: Mapped[int] = mapped_column(ForeignKey("leagues.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(128))
    logo_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    played: Mapped[int] = mapped_column(Integer, default=0)
    won: Mapped[int] = mapped_column(Integer, default=0)
    drawn: Mapped[int] = mapped_column(Integer, default=0)
    lost: Mapped[int] = mapped_column(Integer, default=0)
    goals_for: Mapped[int] = mapped_column(Integer, default=0)
    goals_against: Mapped[int] = mapped_column(Integer, default=0)
    points: Mapped[int] = mapped_column(Integer, default=0)

    league: Mapped["League"] = relationship(back_populates="teams")
    players: Mapped[list["LeaguePlayer"]] = relationship(
        back_populates="team", cascade="all, delete-orphan"
    )


class LeaguePlayer(Base):
    __tablename__ = "league_players"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    team_id: Mapped[int] = mapped_column(ForeignKey("league_teams.id", ondelete="CASCADE"), index=True)
    full_name: Mapped[str] = mapped_column(String(255))
    shirt_number: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    goals: Mapped[int] = mapped_column(Integer, default=0)
    assists: Mapped[int] = mapped_column(Integer, default=0)
    yellow_cards: Mapped[int] = mapped_column(Integer, default=0)
    red_cards: Mapped[int] = mapped_column(Integer, default=0)

    team: Mapped["LeagueTeam"] = relationship(back_populates="players")


class LeagueMatch(Base):
    __tablename__ = "league_matches"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    league_id: Mapped[int] = mapped_column(ForeignKey("leagues.id", ondelete="CASCADE"), index=True)
    round_number: Mapped[int] = mapped_column(Integer, default=1)
    home_team_id: Mapped[int] = mapped_column(
        ForeignKey("league_teams.id", ondelete="CASCADE"), index=True
    )
    away_team_id: Mapped[int] = mapped_column(
        ForeignKey("league_teams.id", ondelete="CASCADE"), index=True
    )
    home_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    away_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    match_date: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="scheduled")  # scheduled | finished
    scorers_json: Mapped[list[dict[str, Any]]] = mapped_column(JSONBType, default=list)

    league: Mapped["League"] = relationship(back_populates="matches")
