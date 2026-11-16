# Afterglow integrations

| Service | Shipped capability | Account and access details |
| --- | --- | --- |
| [Google Calendar](https://developers.google.com/identity/protocols/oauth2/native-app) | Read-only upcoming events using desktop OAuth and PKCE | A Google Cloud Desktop OAuth client is required. Sign-in occurs in the system browser. |
| [Spotify](https://developer.spotify.com/documentation/embeds) | Official embeds for tracks, albums, playlists, shows, episodes and artists | Embed playback varies by account and content. [Spotify Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk/tutorials/getting-started) requires Premium, so it falls outside the free account integration. |
| [YouTube](https://developers.google.com/youtube/terms/required-minimum-functionality) | Save a video URL and open it in the default browser | The browser uses its existing session. In-app playback was deferred because YouTube requires embedded player client identification. |
| [Steam](https://partner.steamgames.com/doc/webapi/isteamnews) | Public game news by Steam app ID | Game news works without sign-in. |
| [PlayStation](https://partners.playstation.net/) | Links to public PlayStation pages | Sony provides developer access through PlayStation Partners. PSN friends, presence, and trophies are outside the public integration. |
| [Google Tasks](https://developers.google.com/workspace/tasks/reference/rest/v1/tasks/list) | Local to-do widget in this release | The Tasks API is a possible follow-up for account sync. |
