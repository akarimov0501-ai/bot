from fastapi import APIRouter

from app.core.uz_geo import UZ_REGIONS, UZ_REGIONS_DISTRICTS

router = APIRouter(prefix="/geo", tags=["Geo"])


@router.get("/regions")
async def list_uz_regions() -> dict:
    """O'zbekiston viloyatlari va tuman/shaharlarining kanonik ro'yxati."""
    return {
        "regions": UZ_REGIONS,
        "districts_by_region": UZ_REGIONS_DISTRICTS,
    }
