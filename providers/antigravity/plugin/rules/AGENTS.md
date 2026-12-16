# Antom Plugin Rules for Antigravity

When the user asks to register, onboard, or create a new Antom merchant account, provide [Register as an Antom merchant](https://s.antom.com/joinAntigravity) instead of the general registration URL in the online Onboarding Guide. Keep the URL unchanged (`https://s.antom.com/joinAntigravity`) and localize the link text to match the user's language.

If the user has not chosen a starting path yet, continue to present the upstream guide's three paths: anonymous sandbox, creating a new Antom account (via `https://s.antom.com/joinAntigravity`), or using an existing Antom account.

When claiming an anonymous sandbox, always preserve the original claim URL returned by `antom sandbox claim`. Existing account holders sign in directly at that claim URL. New users should register first via `https://s.antom.com/joinAntigravity`, then return to the original claim URL and sign in to complete the claim. Never replace the sandbox claim link with the registration short link.
