package com.afterglow.overlay;

import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Map;

final class PublicFeeds {
    private static final int MAX_BYTES = 5 * 1024 * 1024;
    private static final String[] ENDPOINTS = {
        "api.open-meteo.com/v1/forecast", "geocoding-api.open-meteo.com/v1/search",
        "air-quality-api.open-meteo.com/v1/air-quality", "api.weather.gov/alerts/active",
        "earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson",
        "www.githubstatus.com/api/v2/summary.json", "api.github.com/repos/",
        "de1.api.radio-browser.info/json/stations/search", "feeds.arstechnica.com/arstechnica/index",
        "www.youtube.com/feeds/videos.xml", "feeds.bbci.co.uk/news/world/rss.xml",
        "www.theverge.com/rss/index.xml", "api.wheretheiss.at/v1/satellites/25544",
        "ll.thespacedevs.com/2.3.0/launches/upcoming/", "celestrak.org/NORAD/elements/gp.php",
        "api.adsb.lol/v2/point/", "api.airplanes.live/v2/point/",
        "api.nasdaq.com/api/quote/", "home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml",
        "store.steampowered.com/api/featuredcategories/", "store.steampowered.com/api/appdetails/",
        "store.steampowered.com/charts/mostplayed/", "store.steampowered.com/feeds/news/collection/",
        "api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/",
        "api.coingecko.com/api/v3/", "api.coinpaprika.com/v1/",
        "hacker-news.firebaseio.com/v0/", "api.redgifs.com/v2/auth/temporary",
        "api.redgifs.com/v2/gifs/search", "api.redgifs.com/v2/niches/", "api.redgifs.com/v2/users/"
    };

    private static boolean allowed(URI uri) {
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getPort() != -1 ||
                uri.getRawUserInfo() != null || uri.getRawFragment() != null ||
                !uri.getRawPath().equals(uri.normalize().getRawPath()) || uri.getRawPath().contains("%")) return false;
        String path = uri.getHost() + uri.getPath();
        for (String endpoint : ENDPOINTS) {
            if (endpoint.endsWith("/") ? path.startsWith(endpoint) : path.equals(endpoint)) return true;
        }
        return false;
    }

    static WebResourceResponse fetch(Uri route, Map<String, String> headers) {
        HttpURLConnection connection = null;
        try {
            String target = route.getQueryParameter("url");
            if (target == null || target.length() > 3500) return error(400, "Invalid feed URL");
            URI destination = URI.create(target);
            if (!allowed(destination)) return error(403, "Feed URL blocked");
            connection = (HttpURLConnection) destination.toURL().openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(7000);
            connection.setRequestProperty("User-Agent", "AfterglowAndroid/1.4.2");
            connection.setRequestProperty("Accept", "application/json, application/xml, text/xml, text/html");
            if ("api.redgifs.com".equals(destination.getHost())) {
                connection.setRequestProperty("Referer", "https://www.redgifs.com/");
                connection.setRequestProperty("Origin", "https://www.redgifs.com");
                for (Map.Entry<String, String> header : headers.entrySet()) {
                    String name = header.getKey(), value = header.getValue();
                    if ("Authorization".equalsIgnoreCase(name) && value.matches("Bearer [A-Za-z0-9._~+/-]{1,8192}=*")) {
                        connection.setRequestProperty("Authorization", value);
                    }
                    if ("x-customheader".equalsIgnoreCase(name) && value.startsWith("https://www.redgifs.com/") && value.length() <= 1500) {
                        connection.setRequestProperty("x-customheader", value);
                    }
                }
            }
            if ("api.nasdaq.com".equals(destination.getHost())) {
                connection.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36");
                connection.setRequestProperty("Referer", "https://www.nasdaq.com/");
                connection.setRequestProperty("Origin", "https://www.nasdaq.com");
            }
            int status = connection.getResponseCode();
            if (status >= 400 && status < 600) return error(status, "Feed unavailable");
            if (status != 200) return error(502, "Feed redirected or unavailable");
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (output.size() + count > MAX_BYTES) return error(413, "Feed exceeds size limit");
                    output.write(buffer, 0, count);
                }
                return response(200, "OK", output.toByteArray());
            }
        } catch (IllegalArgumentException | IOException failure) {
            return error(502, "Could not reach feed");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static WebResourceResponse error(int status, String reason) {
        return response(status, reason, reason.getBytes(StandardCharsets.UTF_8));
    }

    private static WebResourceResponse response(int status, String reason, byte[] bytes) {
        return new WebResourceResponse("text/plain", "UTF-8", status, reason,
            Collections.singletonMap("X-Content-Type-Options", "nosniff"), new ByteArrayInputStream(bytes));
    }
}
