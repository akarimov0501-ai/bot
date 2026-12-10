"""Demo ma'lumotlarni (Madina Tortlari va namunaviy katalog) bazaga kiritish skripti."""
import asyncio
from decimal import Decimal

from sqlalchemy import select

from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine
from app.models.core import User
from app.models.shop import Shop, ShopCategory, ShopProduct, default_theme_config
from app.services.subscription import create_initial_trial


async def seed_demo() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        u_res = await db.execute(select(User).where(User.telegram_id == 123456789))
        user = u_res.scalar_one_or_none()
        if user is None:
            user = User(
                telegram_id=123456789,
                full_name="Aziz Demo",
                username="aziz_demo",
                phone="+998901234567",
                region="Farg'ona viloyati",
                district="Farg'ona shahri",
                balance=Decimal("100000.00"),
            )
            db.add(user)
            await db.flush()

        s_res = await db.execute(select(Shop).where(Shop.slug == "madina-tortlari"))
        if s_res.scalar_one_or_none() is None:
            theme = default_theme_config()
            theme["branding"] = {
                "logo_url": "/demo/logo-madina.svg",
                "hero_banner_url": "/demo/hero-patisserie.svg",
                "promo_banners": [
                    {
                        "id": 1,
                        "title": "Yangi yilgacha 20% chegirma",
                        "image_url": "/demo/promo-newyear.svg",
                        "link_category_id": 1,
                    },
                    {
                        "id": 2,
                        "title": "Shahar ichida bepul yetkazish",
                        "image_url": "/demo/promo-delivery.svg",
                        "link_category_id": 2,
                    },
                ],
            }
            theme["texts"] = {
                "hero_title": "Madina Tortlari",
                "hero_subtitle": "Har kuni yangi, tabiiy va halol pishiriqlar",
                "announcement": "31-dekabr bayram buyurtmalari qabuli ochiq!",
                "add_to_cart_label": "Savatga",
                "checkout_label": "Buyurtma berish",
                "footer_note": "Farg'ona sh., Al-Farg'oniy ko'chasi 12",
            }
            shop = Shop(
                owner_id=user.id,
                slug="madina-tortlari",
                name="Madina Tortlari",
                is_public=True,
                region="Farg'ona viloyati",
                district="Farg'ona shahri",
                category_type="Tort va pishiriqlar",
                payment_cash_enabled=True,
                payment_card_enabled=True,
                payment_card_number="8600 1234 5678 9012",
                payment_card_holder="MADINA ULUGBEK",
                min_prep_hours=24,
                theme_config=theme,
            )
            db.add(shop)
            await db.flush()
            await create_initial_trial(db, user.id, "shop", shop.id)

            cat_tort = ShopCategory(shop_id=shop.id, name="Tortlar", emoji="🎂", sort_order=1)
            cat_pishiriq = ShopCategory(shop_id=shop.id, name="Pishiriqlar", emoji="🥐", sort_order=2)
            db.add_all([cat_tort, cat_pishiriq])
            await db.flush()

            db.add_all(
                [
                    ShopProduct(
                        shop_id=shop.id,
                        category_id=cat_tort.id,
                        name="Medovik 1 kg",
                        description="Asalli qatlamlar va tabiiy qaymoqli krem",
                        price=Decimal("180000"),
                        unit="1 kg",
                        image_url="/demo/medovik.svg",
                        emoji="🎂",
                        is_available=True,
                    ),
                    ShopProduct(
                        shop_id=shop.id,
                        category_id=cat_tort.id,
                        name="Medovik 2 kg",
                        description="Katta oilaviy bayram torti, rezavor mevali bezak",
                        price=Decimal("340000"),
                        unit="2 kg",
                        image_url="/demo/medovik.svg",
                        emoji="🎂",
                        is_available=True,
                    ),
                    ShopProduct(
                        shop_id=shop.id,
                        category_id=cat_tort.id,
                        name="Napoleon 1 kg",
                        description="Qarsildoq xamir va vanilli krem uyg'unligi",
                        price=Decimal("160000"),
                        unit="1 kg",
                        image_url="/demo/napoleon.svg",
                        emoji="🍰",
                        is_available=True,
                    ),
                    ShopProduct(
                        shop_id=shop.id,
                        category_id=cat_pishiriq.id,
                        name="Kruassan (shokoladli)",
                        description="Sariyog'li fransuz kruassani",
                        price=Decimal("22000"),
                        unit="1 dona",
                        emoji="🥐",
                        is_available=True,
                    ),
                ]
            )
        await db.commit()


if __name__ == "__main__":
    asyncio.run(seed_demo())
