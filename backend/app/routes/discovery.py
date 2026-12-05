import json
import os
from typing import Literal
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.routes.auth import current_session

router = APIRouter(prefix='/api/discovery', tags=['Hackathon discovery'])
SCRAPER_URL = os.getenv('HACKATHON_SCRAPER_URL', 'http://127.0.0.1:8080').rstrip('/')
PLATFORMS = {
    'devfolio', 'unstop', 'devpost', 'mlh', 'hackerearth',
    'hack2skill', 'devnovate',
}


def _get_upstream(path: str, query: dict[str, str] | None = None, timeout: float = 55.0) -> dict:
    url = f'{SCRAPER_URL}{path}'
    if query:
        url = f'{url}?{urlencode(query)}'
    request = Request(url, headers={'Accept': 'application/json', 'User-Agent': 'KAHE-Hackathon-Portal/1.0'})
    try:
        with urlopen(request, timeout=timeout) as response:
            payload = json.loads(response.read().decode('utf-8'))
    except HTTPError as exc:
        if exc.code == 404:
            raise HTTPException(status_code=404, detail='The requested event was not found by the scraper.') from exc
        raise HTTPException(status_code=503, detail='The hackathon scraper returned an error. Try again shortly.') from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise HTTPException(status_code=503, detail='The hackathon scraper is unavailable. Check that its service is running.') from exc
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail='The hackathon scraper returned an invalid response.') from exc
    if not isinstance(payload, dict):
        raise HTTPException(status_code=502, detail='The hackathon scraper returned an invalid response.')
    return payload


@router.get('/hackathons')
def get_hackathons(
    platform: str | None = Query(default=None),
    mode: Literal['online', 'offline'] | None = Query(default=None),
    refresh: bool = Query(default=False),
    _identity=Depends(current_session),
):
    query: dict[str, str] = {}
    if platform:
        normalized_platform = platform.strip().lower()
        if normalized_platform not in PLATFORMS:
            raise HTTPException(status_code=422, detail='Unsupported hackathon platform filter.')
        query['platform'] = normalized_platform
    if mode:
        query['mode'] = mode
    if refresh:
        query['refresh'] = 'true'
    payload = _get_upstream('/api/v1/hackathons', query or None)
    if payload.get('status') != 'success' or not isinstance(payload.get('data'), list):
        raise HTTPException(status_code=502, detail='The hackathon scraper returned an unexpected response.')
    return payload


@router.get('/hackathons/stream')
def stream_hackathons(_identity=Depends(current_session)):
    request = Request(f'{SCRAPER_URL}/api/v1/hackathons/stream', headers={'Accept': 'text/event-stream', 'User-Agent': 'KAHE-Hackathon-Portal/1.0'})
    try:
        upstream = urlopen(request, timeout=15.0)
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        raise HTTPException(status_code=503, detail='The live scraper stream is unavailable.') from exc

    def chunks():
        try:
            while True:
                chunk = upstream.read1(4096) if hasattr(upstream, 'read1') else upstream.read(4096)
                if not chunk:
                    break
                yield chunk
        finally:
            upstream.close()

    return StreamingResponse(chunks(), media_type='text/event-stream', headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'})


@router.get('/hackathons/{event_id}')
def get_hackathon(event_id: str, _identity=Depends(current_session)):
    try:
        payload = _get_upstream(f'/api/v1/hackathons/{quote(event_id, safe="")}', timeout=55.0)
    except HTTPException as exc:
        if exc.status_code != 404:
            raise
        listing = _get_upstream('/api/v1/hackathons', timeout=55.0)
        events = listing.get('data')
        if not isinstance(events, list):
            raise HTTPException(status_code=502, detail='The hackathon scraper returned an unexpected event list.') from exc
        event = next((item for item in events if isinstance(item, dict) and event_id in {
            str(item.get('id') or ''), str(item.get('slug') or ''), str(item.get('external_id') or '')
        }), None)
        if event is None:
            raise HTTPException(status_code=404, detail='Event not found.') from exc
        return {'event': event}
    if payload.get('status') != 'success' or not isinstance(payload.get('data'), dict):
        raise HTTPException(status_code=502, detail='The hackathon scraper returned an unexpected event response.')
    return {'event': payload['data']}


@router.get('/status')
def scraper_status(_identity=Depends(current_session)):
    try:
        payload = _get_upstream('/health', timeout=4.0)
    except HTTPException:
        return {'connected': False, 'status': 'unavailable'}
    return {'connected': payload.get('status') == 'healthy', 'status': payload.get('status', 'unknown')}
