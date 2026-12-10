from fastapi import APIRouter

from app.api.v1 import auth, erp, liga, media, shops

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(media.router)
api_router.include_router(shops.router)
api_router.include_router(erp.router)
api_router.include_router(liga.router)
