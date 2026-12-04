from agents import coach_agent


def test_opt_in_memory_extraction_keeps_explicit_training_preferences(monkeypatch):
    saved = []
    monkeypatch.setattr(coach_agent, "remember", lambda user_id, fact, category: saved.append((user_id, fact, category)))

    coach_agent._auto_extract_memories("athlete-1", "I train at 7 PM.")

    assert saved == [("athlete-1", "I train at 7 PM.", "schedule")]


def test_auto_memory_never_stores_health_or_medical_details(monkeypatch):
    saved = []
    monkeypatch.setattr(coach_agent, "remember", lambda *args, **kwargs: saved.append(args))

    messages = [
        "I have recurring pain in my left knee.",
        "I avoid peanuts because I am allergic.",
        "I take medication for thyroid disease.",
        "I was diagnosed with asthma.",
        "I have ongoing back injury restrictions.",
    ]
    for message in messages:
        coach_agent._auto_extract_memories("athlete-1", message)

    assert saved == []


def test_auto_memory_still_stores_non_sensitive_food_preferences(monkeypatch):
    saved = []
    monkeypatch.setattr(coach_agent, "remember", lambda user_id, fact, category: saved.append((fact, category)))

    coach_agent._auto_extract_memories("athlete-1", "I prefer vegetarian meals with paneer.")

    assert saved == [("I prefer vegetarian meals with paneer.", "food_preference")]
