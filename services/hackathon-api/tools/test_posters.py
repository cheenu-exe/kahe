import unittest
from engine_adapter import map_unstop, map_devfolio, map_devpost, map_hack2skill, map_mlh, map_devnovate, _poster_url
from service import _engine_event, _normalize_event

class PosterTests(unittest.TestCase):
    def test_source_mapping(self):
        url = "https://cdn.example.org/event.png"
        fixtures = [(map_unstop, {"raw_data":{"banner":url}}),
                    (map_devfolio, {"images":{"cover":url}}),
                    (map_devpost, {"images":{"thumbnail":url}}),
                    (map_hack2skill, {"thumbnail":url}),
                    (map_mlh, {"image":url}),
                    (map_devnovate, {"raw_data":{"bannerUrl":url}})]
        for mapper, event in fixtures:
            with self.subTest(mapper=mapper.__name__):
                fields=mapper(event)
                self.assertEqual(fields["poster_url"],url)
                self.assertEqual(_engine_event("test",fields)["poster_url"],url)
    def test_nested_and_relative_variants(self):
        self.assertEqual(_poster_url({"original":{"url":"https://cdn.example.org/full.png"}}),"https://cdn.example.org/full.png")
        self.assertEqual(_poster_url({"150x150":"https://cdn.example.org/small.png","900x600":"https://cdn.example.org/big.png"}),"https://cdn.example.org/big.png")
        self.assertEqual(_poster_url("/uploads/cover.png",base="https://example.org/event"),"https://example.org/uploads/cover.png")
        self.assertIsNone(map_unstop({"raw_data":{"organisation":{"logo":"https://example.org/logo.png"}}})["poster_url"])

    def test_missing_and_invalid(self):
        self.assertIsNone(map_devfolio({"images":{"logo":"https://example.org/logo.png"}})["poster_url"])
        self.assertIsNone(_poster_url("javascript:alert(1)","data:image/png;base64,abc","https://user:pass@example.org/a"))
        self.assertIsNone(_normalize_event({"title":"Example"})["poster_url"])
        self.assertEqual(_poster_url("//cdn.example.org/image.png"),"https://cdn.example.org/image.png")

if __name__ == "__main__":
    unittest.main()
