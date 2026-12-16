# 1soul: How It Works

> **Status: unverified against 1soul.ai.** The public site (https://1soul.ai) only
> describes relationship analysis, reply help and meeting people. It documents no
> profile setup, goal selection, event recommendations, availability lookup, reminders,
> API or MCP server. The flow below is the intended design for this integration, not a
> confirmed description of 1soul's behaviour. Verify each step with the 1soul team
> before building on it.

```mermaid
flowchart TD
    Start([Start]) --> A[1. Set up profile<br/>location, gender]
    A --> B{2. Goal?}
    B -- Dating --> C
    B -- Friendship --> C
    B -- Cofounder --> C
    B -- Mix --> C
    C[3. Ask about a recent highlight] --> D{Answer specific enough?}
    D -- No, fewer than 2 follow-ups --> E[Ask a more specific question] --> D
    D -- No, 2 follow-ups already asked --> F
    D -- Yes --> F[Save interests to profile]
    F --> G[4. Recommend current events<br/>e.g. London plays, filtered by goal]
    G --> H{5. Dates available<br/>and seats left?}
    H -- No --> G2{Other recommendations left?}
    G2 -- Yes --> G
    G2 -- No --> X([End: nothing available now])
    H -- Yes --> I[6. You pick a date]
    I --> J[7. Set a reminder<br/>you book the tickets yourself]
    J -- Change your mind --> H
    J --> Z([End])
```

## The steps

1. **Set up your profile**: tell 1soul where you live and your gender.
2. **Choose a goal**: dating, friendship, a cofounder, or a mix. The goal should shape
   which events are recommended in step 4 (for example, a founders' meetup suits a
   cofounder goal and not a date).
3. **Share what you enjoy**: if your answer is vague, 1soul asks a more specific
   question. It asks at most two follow-ups, then moves on so the user is never stuck.
4. **Get recommendations**: 1soul suggests current events that match your interests.
5. **Check availability**: 1soul looks up dates and seats left. If nothing is
   available, it goes back to the next recommendation, and ends if none are left.
6. **Pick a date**: you can change it at any time.
7. **Get a reminder**: 1soul sets one before the event. You book the tickets yourself.

## Logic fixes from the first draft

- Every follow-up answer is now re-checked, with a cap of two. Before, a follow-up
  skipped the check, and a loop without a cap could run forever.
- The goal decision now has distinct branches, including "mix". Before, both branches
  led to the same place and cofounder was not a separate branch.
- Availability is a decision with a failure path. Before, the flow assumed every event
  had seats.
- Changing your mind goes back to availability, so a new date is checked before it is
  confirmed.
- Start and end nodes are explicit.
