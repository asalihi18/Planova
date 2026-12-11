"""Tests für das Profil."""


def test_me_returns_profile_created_by_trigger(api):
    r = api.client.get("/me")
    assert r.status_code == 200
    body = r.json()
    assert body["display_name"] == "Anna"
    assert body["timezone"] == "Europe/Vienna" and body["theme"] == "auto"
    assert body["ects_goal"] == 180
