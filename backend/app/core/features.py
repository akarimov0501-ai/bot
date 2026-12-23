"""Yangi funksiyalar ro'yxati (feature flags).

Yangi funksiya qo'shish tartibi:
1. Pastdagi `_ALL` ro'yxatiga yozing. Masalan:
       Feature("product_reviews", "Mahsulotga baho", "Xaridor mahsulotga 1-5 baho beradi"),
2. Kodda himoyalang:
   - API:      `dependencies=[Depends(require_feature("product_reviews"))]`
   - Bot:      `if await is_feature_enabled(db, "product_reviews", telegram_id): ...`
   - Frontend: `const enabled = useFeature('product_reviews');`

Deploydan keyin funksiya faqat super-adminlarga ko'rinadi. Hammaga yoqish yoki butunlay
o'chirish Super-Admin panelidan qilinadi, qayta deploy kerak emas.
"""

from dataclasses import dataclass
from typing import Literal, get_args

FeatureMode = Literal["off", "admin", "all"]
FEATURE_MODES: tuple[str, ...] = get_args(FeatureMode)
DEFAULT_FEATURE_MODE: FeatureMode = "admin"


@dataclass(frozen=True)
class Feature:
    key: str
    name: str
    description: str = ""


_ALL: list[Feature] = [
    # Yangi funksiyalar shu yerga qo'shiladi
    Feature("debt_ledger", "Nasiya daftari", "Sotuvchi nasiya va to'lovlarni yozib boradi"),
    Feature("custom_domain", "O'z domeni", "Sotuvchi o'z domenini ulaydi, do'kon alohida sayt bo'lib ochiladi"),
    Feature(
        "discount_reason",
        "Arzonlashtirish sababi",
        "Chegirma sababi va muddati yoziladi, vitrinada alohida bo'lim chiqadi",
    ),
]

FEATURES: dict[str, Feature] = {f.key: f for f in _ALL}
