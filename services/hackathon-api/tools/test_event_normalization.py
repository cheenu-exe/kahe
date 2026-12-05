import unittest
from event_normalization import normalize_events, platform_counts
class NormalizeTests(unittest.TestCase):
    def setUp(self):
        self.a={"id":"u1","title":"Hacksprint 3.0","platform":"unstop","organizer":"Karpagam Academy of Higher Education","location":"Coimbatore, Tamil Nadu","end_date":"2027-02-06","registration_end":"2026-12-28","url":"https://example.org/u"}
        self.b={"id":"d1","title":"HACKSPRINT 3.0","platform":"devnovate","organizer":"Hacksprint 3.0 X KAHE","location":"Karpagam Academy of Higher Education,Coimbatore","start_date":"2027-02-05","end_date":"2027-02-06","registration_end":"2026-12-28","url":"https://example.org/d","poster_url":"https://example.org/poster.png"}
    def test_merge(self):
        result=normalize_events([self.b,self.a])
        self.assertEqual(len(result),1)
        self.assertEqual(result[0]["id"],"u1")
        self.assertEqual(set(result[0]["aliases"]),{"u1","d1"})
        self.assertEqual(result[0]["poster_url"],self.b["poster_url"])
        self.assertEqual(len(result[0]["source_records"]),2)
        self.assertEqual(result,normalize_events([self.a,self.b]))
        self.assertEqual(platform_counts(result,["unstop","devnovate"]),{"unstop":1,"devnovate":1})
    def test_different_editions(self):
        self.b["title"]="Hacksprint 4.0"
        self.assertEqual(len(normalize_events([self.a,self.b])),2)
    def test_conflicting_dates(self):
        self.b["end_date"]="2027-03-06"
        self.assertEqual(len(normalize_events([self.a,self.b])),2)
    def test_insufficient_evidence(self):
        self.b["registration_end"]=None
        self.b["location"]="Delhi"
        self.assertEqual(len(normalize_events([self.a,self.b])),2)
