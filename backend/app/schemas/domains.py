from typing import Literal

from pydantic import BaseModel, Field


class DomainIn(BaseModel):
    domain: str = Field(min_length=1, max_length=255)


class DnsRecordOut(BaseModel):
    type: Literal["A", "TXT"]
    name: str
    value: str


class DomainOut(BaseModel):
    domain: str
    is_verified: bool
    records: list[DnsRecordOut]
    problems: list[str]


class SiteOut(BaseModel):
    slug: str
