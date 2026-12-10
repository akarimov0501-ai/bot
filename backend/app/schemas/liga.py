from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field


class LeagueCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    season: str = "2026"
    region: Optional[str] = None
    channel_id: Optional[str] = None


class LeagueOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    name: str
    season: str
    region: Optional[str] = None
    channel_id: Optional[str] = None
    status: str
    created_at: datetime


class TeamCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=128)
    logo_url: Optional[str] = None


class TeamOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    league_id: int
    name: str
    logo_url: Optional[str] = None
    played: int
    won: int
    drawn: int
    lost: int
    goals_for: int
    goals_against: int
    points: int


class PlayerCreateIn(BaseModel):
    team_id: int
    full_name: str = Field(min_length=2, max_length=255)
    shirt_number: Optional[int] = Field(default=None, ge=1, le=99)


class PlayerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    team_id: int
    full_name: str
    shirt_number: Optional[int] = None
    goals: int
    assists: int


class MatchResultIn(BaseModel):
    home_score: int = Field(ge=0, le=99)
    away_score: int = Field(ge=0, le=99)
    scorers: list[dict[str, Any]] = Field(
        default_factory=list,
        description="[{player_id: int, goals: int}]",
    )


class MatchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    league_id: int
    round_number: int
    home_team_id: int
    away_team_id: int
    home_score: Optional[int] = None
    away_score: Optional[int] = None
    match_date: Optional[datetime] = None
    status: str
    scorers_json: list[dict[str, Any]] = []
