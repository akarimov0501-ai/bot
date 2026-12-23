from fastapi import APIRouter

from app.api.v1 import admin, auth, debts, domains, features, geo, market, media, page_editor, payments, shops

api_router = APIRouter()
api_router.include_router(admin.router)
api_router.include_router(auth.router)
api_router.include_router(debts.router)
api_router.include_router(domains.router)
api_router.include_router(features.router)
api_router.include_router(geo.router)
api_router.include_router(market.router)
api_router.include_router(media.router)
api_router.include_router(page_editor.router)
api_router.include_router(payments.router)
api_router.include_router(shops.router)
