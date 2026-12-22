"""How many tokens an answer of the AI model may take, by model.

A model that always thinks before it answers has that thinking counted by the provider inside the limit of the
answer ("Thinking counts toward max_tokens, so leave room for it"); with too small a limit the answer is cut before
its first word. Such a model gets room for the thinking on top of what the caller needs for the answer itself: the
provider's own number for short classifying answers, as read on 22.12.2026.
The models that were on the list before that day are asked exactly as they always were. A model that joins the list
later gets the room, unless it is put into BARE on purpose."""

BARE = ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2')
THINKING_ROOM = 1024


def answer_limit(model, base: int) -> int:
    """The limit to send for `model` when the answer itself needs `base` tokens."""
    return base if model in BARE else base + THINKING_ROOM
