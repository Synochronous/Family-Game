BIRTHDAY BOY QUESTION TEMPLATE
===============================

Each entry contains exactly ONE question. Add entries to questions.json > birthdayQuestions.

1. Copy an entry from BIRTHDAY_BOY_QUESTION_TEMPLATE.json into the birthdayQuestions array.
2. Give every entry and question a unique ID.
3. Replace the question and all four answer choices.
4. Set correctAnswer to the zero-based correct answer index: 0=A, 1=B, 2=C, 3=D.
5. Use child-appropriate, realistic distractors.
6. Every Birthday Boy question has the same fixed base value of $250.

In Jeopardy Game Setup, choose the Birthday Boy finale format once:
- 3-Question Bundle: after the regular Jeopardy question limit, selecting the single Birthday Boy tile randomly draws up to three unused questions and presents them in sequence.
- Individual Questions: after the regular Jeopardy question limit, selecting the same single Birthday Boy tile randomly draws one unused question.

Both formats use one category, one selectable $250 tile, and a counter showing how many questions remain. Players select the tile in turn, just as in regular Jeopardy. The board returns after each tile selection until all questions have been used. If fewer than three questions remain in Bundle mode, the final selection contains only the remaining question or questions.

Every selected question is marked used. Both formats share the same team streak multiplier:
- Each consecutive correct answer increases the multiplier by 0.1, capped at x2.0.
- A wrong answer or timeout resets that team's streak.
- Each correct answer pays immediately at $250 multiplied by the team's current streak multiplier.
- There is no extra bundle-completion bonus.

The template is documentation only. The game loads questions.json > birthdayQuestions.
