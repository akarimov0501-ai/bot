"""O'zbekiston viloyatlari va shahar/tumanlarining yagona kanonik ro'yxati."""

from __future__ import annotations

import re

UZ_REGIONS_DISTRICTS: dict[str, list[str]] = {
    "Farg'ona viloyati": [
        "Farg'ona shahri",
        "Marg'ilon shahri",
        "Qo'qon shahri",
        "Quvasoy shahri",
        "Beshariq tumani",
        "Bog'dod tumani",
        "Buvayda tumani",
        "Dang'ara tumani",
        "Farg'ona tumani",
        "Furqat tumani",
        "O'zbekiston tumani",
        "Oltiariq tumani",
        "Qo'shtepa tumani",
        "Quva tumani",
        "Rishton tumani",
        "So'x tumani",
        "Toshloq tumani",
        "Uchko'prik tumani",
        "Yozyovon tumani",
    ],
    "Namangan viloyati": [
        "Namangan shahri",
        "Chortoq tumani",
        "Chust tumani",
        "Davlatobod tumani",
        "Kosonsoy tumani",
        "Mingbuloq tumani",
        "Namangan tumani",
        "Norin tumani",
        "Pop tumani",
        "To'raqo'rg'on tumani",
        "Uchqo'rg'on tumani",
        "Uychi tumani",
        "Yangi Namangan tumani",
        "Yangiqo'rg'on tumani",
    ],
    "Andijon viloyati": [
        "Andijon shahri",
        "Xonobod shahri",
        "Andijon tumani",
        "Asaka tumani",
        "Baliqchi tumani",
        "Bo'ston tumani",
        "Buloqboshi tumani",
        "Izboskan tumani",
        "Jalaquduq tumani",
        "Marhamat tumani",
        "Oltinko'l tumani",
        "Paxtaobod tumani",
        "Qo'rg'ontepa tumani",
        "Shahrixon tumani",
        "Ulug'nor tumani",
        "Xo'jaobod tumani",
    ],
    "Toshkent shahri": [
        "Bektemir tumani",
        "Chilonzor tumani",
        "Mirobod tumani",
        "Mirzo Ulug'bek tumani",
        "Olmazor tumani",
        "Sergeli tumani",
        "Shayxontohur tumani",
        "Uchtepa tumani",
        "Yakkasaroy tumani",
        "Yangi Hayot tumani",
        "Yashnobod tumani",
        "Yunusobod tumani",
    ],
    "Toshkent viloyati": [
        "Angren shahri",
        "Bekobod shahri",
        "Chirchiq shahri",
        "Nurafshon shahri",
        "Ohangaron shahri",
        "Olmaliq shahri",
        "Yangiyo'l shahri",
        "Bekobod tumani",
        "Bo'ka tumani",
        "Bo'stonliq tumani",
        "Chinoz tumani",
        "O'rta Chirchiq tumani",
        "Ohangaron tumani",
        "Oqqo'rg'on tumani",
        "Parkent tumani",
        "Piskent tumani",
        "Qibray tumani",
        "Quyi Chirchiq tumani",
        "Toshkent tumani",
        "Yangiyo'l tumani",
        "Yuqori Chirchiq tumani",
        "Zangiota tumani",
    ],
    "Samarqand viloyati": [
        "Samarqand shahri",
        "Kattaqo'rg'on shahri",
        "Bulung'ur tumani",
        "Ishtixon tumani",
        "Jomboy tumani",
        "Kattaqo'rg'on tumani",
        "Narpay tumani",
        "Nurobod tumani",
        "Oqdaryo tumani",
        "Pastdarg'om tumani",
        "Paxtachi tumani",
        "Payariq tumani",
        "Qo'shrabot tumani",
        "Samarqand tumani",
        "Toyloq tumani",
        "Urgut tumani",
    ],
    "Buxoro viloyati": [
        "Buxoro shahri",
        "Kogon shahri",
        "Buxoro tumani",
        "G'ijduvon tumani",
        "Jondor tumani",
        "Kogon tumani",
        "Olot tumani",
        "Peshku tumani",
        "Qorako'l tumani",
        "Qorovulbozor tumani",
        "Romitan tumani",
        "Shofirkon tumani",
        "Vobkent tumani",
    ],
    "Qashqadaryo viloyati": [
        "Qarshi shahri",
        "Shahrisabz shahri",
        "Chiroqchi tumani",
        "Dehqonobod tumani",
        "G'uzor tumani",
        "Kasbi tumani",
        "Kitob tumani",
        "Ko'kdala tumani",
        "Koson tumani",
        "Mirishkor tumani",
        "Muborak tumani",
        "Nishon tumani",
        "Qamashi tumani",
        "Qarshi tumani",
        "Shahrisabz tumani",
        "Yakkabog' tumani",
    ],
    "Surxondaryo viloyati": [
        "Termiz shahri",
        "Angor tumani",
        "Bandixon tumani",
        "Boysun tumani",
        "Denov tumani",
        "Jarqo'rg'on tumani",
        "Muzrabot tumani",
        "Oltinsoy tumani",
        "Qiziriq tumani",
        "Qumqo'rg'on tumani",
        "Sariosiyo tumani",
        "Sherobod tumani",
        "Sho'rchi tumani",
        "Termiz tumani",
        "Uzun tumani",
    ],
    "Xorazm viloyati": [
        "Urganch shahri",
        "Xiva shahri",
        "Bog'ot tumani",
        "Gurlan tumani",
        "Qo'shko'pir tumani",
        "Shovot tumani",
        "Tuproqqal'a tumani",
        "Urganch tumani",
        "Xazorasp tumani",
        "Xiva tumani",
        "Xonqa tumani",
        "Yangiariq tumani",
        "Yangibozor tumani",
    ],
    "Navoiy viloyati": [
        "Navoiy shahri",
        "Zarafshon shahri",
        "G'ozg'on shahri",
        "Karmana tumani",
        "Konimex tumani",
        "Navbahor tumani",
        "Nurota tumani",
        "Qiziltepa tumani",
        "Tomdi tumani",
        "Uchquduq tumani",
        "Xatirchi tumani",
    ],
    "Jizzax viloyati": [
        "Jizzax shahri",
        "Arnasoy tumani",
        "Baxmal tumani",
        "Do'stlik tumani",
        "Forish tumani",
        "G'allaorol tumani",
        "Mirzacho'l tumani",
        "Paxtakor tumani",
        "Sharof Rashidov tumani",
        "Yangiobod tumani",
        "Zafarobod tumani",
        "Zarbdor tumani",
        "Zomin tumani",
    ],
    "Sirdaryo viloyati": [
        "Guliston shahri",
        "Shirin shahri",
        "Yangiyer shahri",
        "Boyovut tumani",
        "Guliston tumani",
        "Mirzaobod tumani",
        "Oqoltin tumani",
        "Sardoba tumani",
        "Sayxunobod tumani",
        "Sirdaryo tumani",
        "Xovos tumani",
    ],
    "Qoraqalpog'iston Respublikasi": [
        "Nukus shahri",
        "Amudaryo tumani",
        "Beruniy tumani",
        "Bo'zatov tumani",
        "Chimboy tumani",
        "Ellikqal'a tumani",
        "Kegeyli tumani",
        "Mo'ynoq tumani",
        "Nukus tumani",
        "Qanliko'l tumani",
        "Qo'ng'irot tumani",
        "Qorao'zak tumani",
        "Shumanay tumani",
        "Taxiatosh tumani",
        "Taxtako'pir tumani",
        "To'rtko'l tumani",
        "Xo'jayli tumani",
    ],
}

UZ_REGIONS: list[str] = list(UZ_REGIONS_DISTRICTS.keys())

_APOSTROPHE_RE = re.compile(r"[‘’`ʻʼ]")


def _norm_key(value: str) -> str:
    cleaned = _APOSTROPHE_RE.sub("'", value.strip().lower())
    return re.sub(r"\s+", " ", cleaned)


_REGION_BY_NORM: dict[str, str] = {_norm_key(r): r for r in UZ_REGIONS}


def normalize_region(region: str) -> str:
    """Viloyat nomini kanonik ko'rinishga keltiradi (topilmasa asl matnni qaytaradi)."""
    stripped = region.strip()
    return _REGION_BY_NORM.get(_norm_key(stripped), stripped)


def normalize_district(region: str, district: str) -> str:
    """Berilgan viloyat ichidagi tuman/shahar nomini kanonik ko'rinishga keltiradi.

    Aniq yoki yagona qisqa moslik (masalan 'Chilonzor' -> 'Chilonzor tumani') topilsa
    kanonik nomni qaytaradi; aks holda apostroflari tartiblangan matnni qaytaradi.
    """
    canonical_region = normalize_region(region)
    stripped = _APOSTROPHE_RE.sub("'", re.sub(r"\s+", " ", district.strip()))
    candidates = UZ_REGIONS_DISTRICTS.get(canonical_region)
    if not candidates:
        return stripped

    key = _norm_key(stripped)
    for item in candidates:
        if _norm_key(item) == key:
            return item

    # Qisqa nom bilan yagona moslik (masalan "Yunusobod" -> "Yunusobod tumani")
    prefix_matches = [
        item
        for item in candidates
        if _norm_key(item).removesuffix(" tumani").removesuffix(" shahri") == key
    ]
    if len(prefix_matches) == 1:
        return prefix_matches[0]

    return stripped
