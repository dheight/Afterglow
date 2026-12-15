package com.afterglow.livefadr;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

final class Jellyfin {
    record Song(String id, String title, String artist, String album, String albumId, long duration) {}
    record Page(List<Song> songs, int total) {}
    record Shelf(String id, String name, String artist) {}
    record Shelves(List<Shelf> entries, int total) {}

    final String server;
    final String device;
    final String token;
    final String userId;

    Jellyfin(String server, String device, String token, String userId) {
        URI uri = URI.create(server.trim());
        if (uri.getHost() == null || uri.getRawUserInfo() != null || uri.getRawQuery() != null ||
                uri.getRawFragment() != null || !("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) {
            throw new IllegalArgumentException("Enter the full Jellyfin server URL.");
        }
        this.server = uri.toString().replaceAll("/+$", "");
        this.device = device;
        this.token = token;
        this.userId = userId;
    }

    Jellyfin signIn(String username, String password) throws Exception {
        JSONObject credentials = new JSONObject().put("Username", username).put("Pw", password);
        JSONObject response = json("/Users/AuthenticateByName", credentials);
        String accessToken = response.getString("AccessToken");
        String id = response.getJSONObject("User").getString("Id");
        if (accessToken.trim().isEmpty() || id.trim().isEmpty()) throw new IOException("Jellyfin returned an incomplete session.");
        return new Jellyfin(server, device, accessToken, id);
    }

    Page songs(String search, int offset, Shelf shelf, boolean artistShelf) throws Exception {
        String sort = shelf != null && !artistShelf ? "ParentIndexNumber,IndexNumber,SortName" : "SortName";
        String query = itemsQuery("Audio", search, offset, sort);
        if (shelf != null) {
            query += artistShelf ? "&artistIds=" + encode(shelf.id()) : "&parentId=" + encode(shelf.id());
        }
        JSONObject response = json(query, null);
        JSONArray items = response.getJSONArray("Items");
        List<Song> songs = new ArrayList<>(items.length());
        for (int index = 0; index < items.length(); index++) {
            JSONObject item = items.getJSONObject(index);
            JSONArray artists = item.optJSONArray("Artists");
            songs.add(new Song(item.getString("Id"), item.optString("Name", "Untitled"),
                artists == null ? "" : artists.optString(0), item.optString("Album"), item.optString("AlbumId"),
                item.optLong("RunTimeTicks") / 10_000));
        }
        return new Page(songs, response.optInt("TotalRecordCount", offset + songs.size()));
    }

    Shelves shelves(String kind, String search, int offset) throws Exception {
        String path = kind.equals("MusicArtist")
            ? "/Artists/AlbumArtists?userId=" + encode(userId) + "&limit=60&enableTotalRecordCount=true"
                + "&startIndex=" + offset + "&sortBy=SortName&sortOrder=Ascending&searchTerm=" + encode(search)
            : itemsQuery(kind, search, offset, "SortName");
        JSONObject response = json(path, null);
        JSONArray items = response.getJSONArray("Items");
        List<Shelf> entries = new ArrayList<>(items.length());
        for (int index = 0; index < items.length(); index++) {
            JSONObject item = items.getJSONObject(index);
            entries.add(new Shelf(item.getString("Id"), item.optString("Name", "Untitled"), item.optString("AlbumArtist")));
        }
        return new Shelves(entries, response.optInt("TotalRecordCount", offset + entries.size()));
    }

    private String itemsQuery(String type, String search, int offset, String sort) {
        String query = "/Items?userId=" + encode(userId) + "&recursive=true&includeItemTypes=" + type
            + "&sortBy=" + sort + "&sortOrder=Ascending&limit=60&startIndex=" + offset;
        return search.trim().isEmpty() ? query : query + "&searchTerm=" + encode(search);
    }

    HttpURLConnection stream(Song song, long offsetMs) throws IOException {
        String start = offsetMs == 0 ? "" : "&startTimeTicks=" + offsetMs * 10_000;
        return connection("/Audio/" + encode(song.id()) + "/stream.wav?static=false&audioCodec=pcm_s16le"
            + "&audioSampleRate=44100&audioChannels=2&allowAudioStreamCopy=false&enableAutoStreamCopy=false" + start);
    }

    byte[] cover(Song song) throws IOException {
        String id = song.albumId().isEmpty() ? song.id() : song.albumId();
        HttpURLConnection response = connection("/Items/" + encode(id) + "/Images/Primary?maxWidth=512&maxHeight=512");
        try {
            if (response.getResponseCode() != 200) return null;
            try (InputStream input = response.getInputStream()) {
                return readBytes(input, 2 * 1024 * 1024);
            }
        } finally {
            response.disconnect();
        }
    }

    private JSONObject json(String path, JSONObject body) throws Exception {
        HttpURLConnection connection = connection(path);
        try {
            if (body != null) {
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                try (var output = connection.getOutputStream()) {
                    output.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            requireSuccess(connection);
            try (InputStream input = connection.getInputStream()) {
                return new JSONObject(new String(readBytes(input, 8 * 1024 * 1024), StandardCharsets.UTF_8));
            }
        } finally {
            connection.disconnect();
        }
    }

    private static byte[] readBytes(InputStream input, int maxBytes) throws IOException {
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (data.size() + count > maxBytes) throw new IOException("Jellyfin response is too large.");
            data.write(buffer, 0, count);
        }
        return data.toByteArray();
    }

    private HttpURLConnection connection(String path) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) URI.create(server + path).toURL().openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(10_000);
        connection.setReadTimeout(15_000);
        String authorization = "MediaBrowser Client=\"Live Fadr\", Device=\"Android\", DeviceId=\"" + device + "\", Version=\"0.1.0\"";
        if (token != null) authorization += ", Token=\"" + token + "\"";
        connection.setRequestProperty("Authorization", authorization);
        return connection;
    }

    static void requireSuccess(HttpURLConnection connection) throws IOException {
        int status = connection.getResponseCode();
        if (status == 401 || status == 403) throw new IOException("Jellyfin denied access. Check your credentials and permissions.");
        if (status / 100 == 3) throw new IOException("Use your final Jellyfin server URL. The server redirected the request.");
        if (status / 100 != 2) throw new IOException("Jellyfin returned HTTP " + status + ".");
    }

    private static String encode(String value) {
        try { return URLEncoder.encode(value, "UTF-8"); }
        catch (java.io.UnsupportedEncodingException impossible) { throw new AssertionError(impossible); }
    }
}
