import json
import time
from typing import Any, Optional

from app.core.redis import get_redis

_TTL_SECONDS = 3600
_memory_states: dict[str, tuple[float, dict[str, Any]]] = {}


def _state_key(telegram_id: int) -> str:
    return f"botstate:{telegram_id}"


async def get_bot_state(telegram_id: int) -> dict[str, Any]:
    redis_client = await get_redis()
    key = _state_key(telegram_id)
    if redis_client is not None:
        raw = await redis_client.get(key)
        if not raw:
            return {}
        try:
            data = json.loads(raw)
            return data if isinstance(data, dict) else {}
        except json.JSONDecodeError:
            return {}

    entry = _memory_states.get(key)
    if entry is None:
        return {}
    expires_at, data = entry
    if time.monotonic() > expires_at:
        _memory_states.pop(key, None)
        return {}
    return dict(data)


async def set_bot_state(telegram_id: int, data: dict[str, Any]) -> None:
    redis_client = await get_redis()
    key = _state_key(telegram_id)
    if redis_client is not None:
        await redis_client.set(key, json.dumps(data, ensure_ascii=False), ex=_TTL_SECONDS)
        return
    _memory_states[key] = (time.monotonic() + _TTL_SECONDS, dict(data))


async def patch_bot_state(telegram_id: int, **updates: Any) -> dict[str, Any]:
    current = await get_bot_state(telegram_id)
    current.update(updates)
    await set_bot_state(telegram_id, current)
    return current


async def clear_bot_state(telegram_id: int, keys: Optional[list[str]] = None) -> None:
    if keys is None:
        redis_client = await get_redis()
        key = _state_key(telegram_id)
        if redis_client is not None:
            await redis_client.delete(key)
        _memory_states.pop(key, None)
        return

    current = await get_bot_state(telegram_id)
    for k in keys:
        current.pop(k, None)
    await set_bot_state(telegram_id, current)


def reset_memory_bot_states() -> None:
    _memory_states.clear()
