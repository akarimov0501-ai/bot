"""Sotuvchilarning o'z domenlariga SSL oladi va nginx sozlamasini yozadi (F-003).

certbot/certbot konteynerida ishlaydi, faqat standart kutubxonadan foydalanadi. Har daqiqada
backenddan tasdiqlangan domenlarni o'qiydi. nginx'ni o'zi qayta yuklamaydi: buni nginx
konteyneridagi watch_custom_domains.sh faylni tekshirib bajaradi.
"""

import json
import os
import re
import socket
import subprocess
import time
import urllib.request
from pathlib import Path

DOMAINS_URL = os.environ.get("DOMAINS_URL", "http://backend:8000/internal/domains")
LE_DIR = Path(os.environ.get("LE_DIR", "/etc/letsencrypt"))
WEBROOT = os.environ.get("WEBROOT", "/var/www/certbot")
NGINX_LE_DIR = "/etc/letsencrypt"

POLL_SECONDS = 60
RENEW_SECONDS = 12 * 3600
# Let's Encrypt bitta domen uchun soatiga 5 ta xatodan keyin bloklaydi
RETRY_MIN_SECONDS = 20 * 60
RETRY_MAX_SECONDS = 24 * 3600

# Nom nginx sozlamasiga va buyruqqa qo'yiladi, shuning uchun backendga ishonmay qayta tekshiriladi
DOMAIN_RE = re.compile(r"(?=.{4,200}\Z)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]")


def cert_name(domain: str) -> str:
    return f"custom-{domain}"


def cert_file(domain: str) -> Path:
    return LE_DIR / "live" / cert_name(domain) / "fullchain.pem"


def fetch_domains() -> list[str]:
    with urllib.request.urlopen(DOMAINS_URL, timeout=10) as resp:
        return [d for d in json.load(resp) if isinstance(d, str) and DOMAIN_RE.fullmatch(d)]


def resolve(host: str) -> set[str]:
    try:
        return {info[4][0] for info in socket.getaddrinfo(host, 80, type=socket.SOCK_STREAM)}
    except OSError:
        return set()


def host_names(domain: str) -> list[str]:
    """www ham shu serverga qaragan bo'lsa, u ham sertifikatga kiradi."""
    www = f"www.{domain}"
    addresses = resolve(www)
    return [domain, www] if addresses and addresses == resolve(domain) else [domain]


def run_certbot(*args: str) -> bool:
    result = subprocess.run(
        ["certbot", *args, "--config-dir", str(LE_DIR), "--non-interactive"],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        print(f"certbot xatosi: {(result.stderr or result.stdout).strip()[-1500:]}")
    return result.returncode == 0


def issue_certificate(domain: str) -> bool:
    print(f"SSL olinmoqda: {domain}")
    args = ["certonly", "--webroot", "-w", WEBROOT, "--cert-name", cert_name(domain)]
    for name in host_names(domain):
        args += ["-d", name]
    return run_certbot(*args, "--agree-tos", "--register-unsafely-without-email")


def render_config(domains: list[str]) -> str:
    blocks = ["# Avtomatik yoziladi: deploy/domains/sync_domains.py\n"]
    for domain in domains:
        live = f"{NGINX_LE_DIR}/live/{cert_name(domain)}"
        # Sertifikat yangilansa vaqti o'zgaradi, fayl ham o'zgaradi va nginx uni qayta o'qiydi
        issued = int(cert_file(domain).stat().st_mtime)
        blocks.append(
            f"""
server {{
    # sertifikat: {issued}
    listen 443 ssl;
    http2 on;
    server_name {domain} www.{domain};
    ssl_certificate {live}/fullchain.pem;
    ssl_certificate_key {live}/privkey.pem;
    include /etc/nginx/snippets/shop_site.conf;
}}
"""
        )
    return "".join(blocks)


def write_config(content: str) -> None:
    target = LE_DIR / "custom-domains.conf"
    if target.exists() and target.read_text() == content:
        return
    tmp = target.with_suffix(".tmp")
    tmp.write_text(content)
    tmp.replace(target)
    print("nginx sozlamasi yangilandi")


class Syncer:
    def __init__(self) -> None:
        self.failures: dict[str, tuple[int, float]] = {}  # domen -> (xatolar soni, keyingi urinish)
        self.next_renew = 0.0

    def sync(self, now: float) -> None:
        domains = fetch_domains()
        if now >= self.next_renew:
            self.next_renew = now + RENEW_SECONDS
            for domain in domains:
                if cert_file(domain).exists():
                    run_certbot("renew", "--cert-name", cert_name(domain), "--no-random-sleep-on-renew")

        # Bitta domenning sertifikati kechiksa, tayyorlari kutib qolmasin
        write_config(render_config([d for d in domains if cert_file(d).exists()]))
        for domain in domains:
            count, retry_at = self.failures.get(domain, (0, 0.0))
            if cert_file(domain).exists() or now < retry_at:
                continue
            if issue_certificate(domain):
                self.failures.pop(domain, None)
                write_config(render_config([d for d in domains if cert_file(d).exists()]))
            else:
                delay = min(RETRY_MIN_SECONDS * 2**count, RETRY_MAX_SECONDS)
                self.failures[domain] = (count + 1, now + delay)


def main() -> None:
    syncer = Syncer()
    while True:
        try:
            syncer.sync(time.time())
        except Exception as exc:  # backend qayta ishga tushayotgan bo'lishi mumkin
            print(f"Sinxronlash xatosi: {exc}")
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
