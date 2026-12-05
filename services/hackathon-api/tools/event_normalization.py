"""Conservative cross-platform event matching."""
import re
import unicodedata

def key(value):
    return " ".join(re.findall(r"\w+",unicodedata.normalize("NFKC",str(value or "")).casefold()))

def day(event,*fields):
    return next((str(event[f])[:10] for f in fields if event.get(f)),None)

def related(a,b):
    if a.get("id")==b.get("id"): return True
    if not key(a.get("title")) or key(a.get("title"))!=key(b.get("title")): return False
    if a.get("platform")==b.get("platform"): return False
    dates=[(day(a,*f),day(b,*f)) for f in (("start_date","event_start_date"),("end_date","event_end_date"),("registration_end","registration_deadline"))]
    if any(x and y and x!=y for x,y in dates): return False
    matches=sum(bool(x and x==y) for x,y in dates)
    def overlap(x,y):
        x,y=key(x),key(y)
        return bool(x and y and (x==y or (min(len(x),len(y))>=5 and (" "+x+" " in " "+y+" " or " "+y+" " in " "+x+" "))))
    # Match a complete location component (e.g. Coimbatore), never a generic word.
    def places(value):
        return {key(p) for p in str(value or "").split(",") if len(key(p))>=5 and key(p) not in {"india","online","virtual","hybrid","offline","unknown","not provided","tamil nadu"}}
    location=overlap(a.get("location"),b.get("location")) or bool(places(a.get("location")) & places(b.get("location")))
    organizer=overlap(a.get("organizer"),b.get("organizer"))
    return (matches>=2 and (location or organizer)) or (matches>=1 and location and organizer)

def source_records(event):
    return event.get("source_records") or [{"id":event.get("id"),"platform":event.get("platform"),"url":event.get("event_url") or event.get("url"),"registration_url":event.get("registration_url") or event.get("event_url") or event.get("url")}]

def normalize_events(events):
    groups=[]
    order={"unstop":0,"devfolio":1,"devpost":2,"hack2skill":3,"devnovate":4,"mlh":5,"hackerearth":6}
    for event in sorted(events,key=lambda e:(order.get(e.get("platform"),99),str(e.get("id")))):
        target=next((g for g in groups if all(related(event,member) for member in g)),None)
        if target is None: groups.append([event])
        else: target.append(event)
    result=[]
    for group in groups:
        primary=dict(group[0])
        sources={}
        for item in group:
            for record in source_records(item):
                sources[record["id"]]=record
            for field,value in item.items():
                if field not in ("id","platform","external_id","url","event_url","registration_url","source_records","source_platforms","aliases") and not primary.get(field) and value:
                    primary[field]=value
        primary["source_records"]=list(sources.values())
        primary["source_platforms"]=list(dict.fromkeys(r["platform"] for r in sources.values()))
        primary["aliases"]=list(sources)
        result.append(primary)
    return result

def platform_counts(events,platforms):
    return {p:sum(p in (e.get("source_platforms") or [e.get("platform")]) for e in events) for p in platforms}
