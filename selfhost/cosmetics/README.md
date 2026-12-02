# Card backs and table backgrounds

Our own cosmetics for the self-hosted server (roadmap Phase 6b). Each image file here becomes one choice in the game's
settings. The file name is the name players see, so `Twin Suns.png` shows as "Twin Suns".

| Folder | What | Size | Notes |
|---|---|---|---|
| `cardbacks/` | The back of every card in your deck and hand, as your opponents see them | **718 × 1000 px**, portrait (a real card's shape) | Fill the whole image: the game rounds the corners itself. Keep text and logos a little away from the edges. Card backs are drawn small (often 60–120 px wide), so bold designs read best. |
| `backgrounds/` | The table behind the board | **2880 × 1800 px** (16:10) | Cropped to fit the window, so keep the important part near the middle. The board's dark panels cover most of it, so a darker, low-detail image keeps the cards easy to read. |

PNG, JPEG or WebP all work. The deploy converts them to WebP. Try to keep each file under about 5 MB.

These are the same sizes as Karabast's own default card back and table background.
