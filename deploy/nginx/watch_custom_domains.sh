#!/bin/sh
# nginx konteyneri ichida ishlaydi (/docker-entrypoint.d). `domains` konteyneri yozgan sozlamani
# avval tekshiradi, keyin qo'llaydi: xato fayl asosiy botni to'xtatib qo'ymasligi kerak.
SRC="${CUSTOM_DOMAINS_SRC:-/etc/letsencrypt/custom-domains.conf}"
DST="${CUSTOM_DOMAINS_DST:-/etc/nginx/custom/domains.conf}"
INTERVAL="${CUSTOM_DOMAINS_INTERVAL:-15}"
seen="$DST.seen"

# 0 qaytsa: yangi sozlama o'rnatildi
apply() {
    [ -f "$SRC" ] || return 1
    cmp -s "$SRC" "$seen" && return 1
    cp "$SRC" "$seen"
    cp "$DST" "$DST.old" 2>/dev/null || : > "$DST.old"
    cp "$seen" "$DST"
    if nginx -t -q; then
        return 0
    fi
    echo "custom-domains: sozlama xato, avvalgisi qoldirildi"
    cp "$DST.old" "$DST"
    return 1
}

mkdir -p "$(dirname "$DST")"
rm -f "$DST" "$seen"
apply || true

(
    while sleep "$INTERVAL"; do
        if apply; then
            nginx -s reload && echo "custom-domains: yangi sozlama qo'llandi"
        fi
    done
) &
