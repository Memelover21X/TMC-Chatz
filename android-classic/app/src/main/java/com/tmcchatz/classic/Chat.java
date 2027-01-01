package com.tmcchatz.classic;

import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/** The live connection and everything it has told us. Only touch this from the main thread. */
final class Chat {
    static final String GLOBALS = "globals";
    private static final long CLOSE_AFTER_MS = 60_000;

    interface Listener {
        /** something changed. type is the server's message type, or "connection" / "logged_out" */
        void onChat(String type, JSONObject m);
    }

    private static final Chat INSTANCE = new Chat();

    static Chat get() {
        return INSTANCE;
    }

    JSONObject me;
    boolean live;
    final Map<String, JSONObject> users = new HashMap<>();
    final Map<String, JSONObject> servers = new LinkedHashMap<>();
    final Map<String, JSONObject> groups = new LinkedHashMap<>();
    final Map<String, JSONObject> friends = new LinkedHashMap<>();
    final Map<String, Long> recent = new HashMap<>(); // DMs and group chats -> time of the last message
    final Map<String, Integer> mentions = new HashMap<>();
    final Set<String> unread = new HashSet<>();
    final Map<String, List<JSONObject>> messages = new HashMap<>();
    final Set<String> hasMore = new HashSet<>();
    final List<String> quickReactions = new ArrayList<>();
    /** the chat on screen, or null */
    String open;
    private final Map<String, Map<String, Long>> typing = new HashMap<>();
    private final List<Listener> listeners = new ArrayList<>();
    private final List<JSONObject> outbox = new ArrayList<>();

    private WebSocket socket;
    private boolean visible;
    private int retries;
    private final Runnable reconnect = this::connect;
    private final Runnable disconnect = this::close;

    private Chat() { }

    void listen(Listener l) {
        listeners.add(l);
    }

    void unlisten(Listener l) {
        listeners.remove(l);
    }

    private void tell(String type, JSONObject m) {
        for (Listener l : new ArrayList<>(listeners)) l.onChat(type, m);
    }

    // ----- connection -----

    void setVisible(boolean v) {
        visible = v;
        Net.MAIN.removeCallbacks(disconnect);
        if (v) {
            retries = 0;
            connect();
            send(Net.obj("type", "focus", "visible", true));
            if (open != null && unread.contains(open)) markRead(open);
        } else {
            // the server sends push notifications to your other devices when nobody's looking
            send(Net.obj("type", "focus", "visible", false));
            Net.MAIN.removeCallbacks(reconnect);
            Net.MAIN.postDelayed(disconnect, CLOSE_AFTER_MS);
        }
    }

    void connect() {
        Net.MAIN.removeCallbacks(reconnect);
        if (socket != null || !visible || !Net.loggedIn()) return;
        Request q = new Request.Builder().url(Net.url("/api/ws")).build();
        socket = Net.http.newWebSocket(q, new WebSocketListener() {
            @Override
            public void onOpen(WebSocket ws, Response r) {
                ws.send("{\"type\":\"hello\"}");
            }

            @Override
            public void onMessage(WebSocket ws, String text) {
                final JSONObject m;
                try {
                    m = new JSONObject(text);
                } catch (JSONException e) {
                    Log.w("TMCClassic", "odd message", e);
                    return;
                }
                Net.MAIN.post(() -> {
                    if (ws == socket) receive(m);
                });
            }

            @Override
            public void onClosing(WebSocket ws, int code, String reason) {
                ws.close(1000, null);
                Net.MAIN.post(() -> lost(ws, code == 4001 || code == 4003));
            }

            @Override
            public void onFailure(WebSocket ws, Throwable t, Response r) {
                final boolean out = r != null && r.code() == 401;
                Log.w("TMCClassic", "connection lost", t);
                Net.MAIN.post(() -> lost(ws, out));
            }
        });
    }

    private void lost(WebSocket ws, boolean loggedOut) {
        if (ws != socket) return;
        socket = null;
        live = false;
        if (loggedOut) {
            logOutHere();
            return;
        }
        tell("connection", null);
        if (visible) Net.MAIN.postDelayed(reconnect, Math.min(30_000, 1000L << Math.min(retries++, 5)));
    }

    private void close() {
        WebSocket ws = socket;
        socket = null;
        live = false;
        if (ws != null) ws.close(1000, null);
    }

    void logOut() {
        Net.post("/api/logout", new JSONObject(), (data, error) -> { });
        logOutHere();
    }

    private void logOutHere() {
        close();
        Net.MAIN.removeCallbacks(reconnect);
        Net.forgetSession();
        me = null;
        open = null;
        users.clear();
        servers.clear();
        groups.clear();
        friends.clear();
        recent.clear();
        mentions.clear();
        unread.clear();
        messages.clear();
        hasMore.clear();
        typing.clear();
        outbox.clear();
        Images.clear();
        tell("logged_out", null);
    }

    /** false if we're not connected right now */
    boolean send(JSONObject m) {
        return live && socket != null && socket.send(m.toString());
    }

    /** sends now, or as soon as we're connected again */
    void sendWhenLive(JSONObject m) {
        if (!send(m)) outbox.add(m);
    }

    // ----- what the server says -----

    private void receive(JSONObject m) {
        String type = m.optString("type");
        switch (type) {
            case "ready":
                ready(m);
                break;
            case "server":
                putById(servers, m.optJSONObject("server"));
                break;
            case "server_removed":
                servers.remove(m.optString("id"));
                break;
            case "group":
                putById(groups, m.optJSONObject("group"));
                break;
            case "group_removed":
                groups.remove(m.optString("id"));
                recent.remove("g:" + m.optString("id"));
                break;
            case "friends":
                setFriends(m.optJSONArray("friends"));
                break;
            case "user":
                putById(users, m.optJSONObject("user"));
                break;
            case "user_removed":
                users.remove(m.optString("id"));
                break;
            case "me":
                me = m.optJSONObject("me");
                putById(users, me);
                break;
            case "read":
                for (Object c : list(m.optJSONArray("channels"))) clearUnread(String.valueOf(c));
                break;
            case "history":
                history(m);
                break;
            case "message":
                message(m.optJSONObject("message"));
                break;
            case "message_update": {
                JSONObject msg = m.optJSONObject("message");
                if (msg == null) return;
                int i = find(msg.optString("channel"), msg.optString("id"));
                if (i >= 0) messages.get(msg.optString("channel")).set(i, msg);
                break;
            }
            case "reactions": {
                int i = find(m.optString("channel"), m.optString("id"));
                if (i < 0) return;
                try {
                    messages.get(m.optString("channel")).get(i).put("reactions", m.optJSONObject("reactions"));
                } catch (JSONException ignored) {
                    // can't happen: the key isn't null
                }
                break;
            }
            case "message_delete": {
                int i = find(m.optString("channel"), m.optString("id"));
                if (i >= 0) messages.get(m.optString("channel")).remove(i);
                break;
            }
            case "typing": {
                Map<String, Long> who = typing.get(m.optString("channel"));
                if (who == null) typing.put(m.optString("channel"), who = new HashMap<>());
                who.put(m.optString("userId"), System.currentTimeMillis() + 6000);
                break;
            }
            default:
                break; // friend_result, error and open are for the screens; the rest isn't in this app
        }
        tell(type, m);
    }

    private void ready(JSONObject m) {
        live = true;
        retries = 0;
        me = m.optJSONObject("me");
        fill(users, m.optJSONArray("users"));
        fill(servers, m.optJSONArray("servers"));
        fill(groups, m.optJSONArray("groups"));
        setFriends(m.optJSONArray("friends"));
        recent.clear();
        for (Object o : list(m.optJSONArray("dms"))) {
            JSONObject d = (JSONObject) o;
            recent.put(d.optString("channel"), d.optLong("last"));
        }
        unread.clear();
        mentions.clear();
        JSONObject un = m.optJSONObject("unread");
        if (un != null) {
            for (Iterator<String> it = un.keys(); it.hasNext(); ) {
                String key = it.next();
                unread.add(key);
                JSONObject v = un.optJSONObject(key);
                int n = v == null ? 0 : v.optInt("mentions");
                if (n > 0) mentions.put(key, n);
            }
        }
        quickReactions.clear();
        for (Object e : list(m.optJSONArray("quickReactions"))) quickReactions.add(String.valueOf(e));
        // we may have missed messages: load chats again when they're opened (the open one straight away)
        for (Iterator<String> it = messages.keySet().iterator(); it.hasNext(); ) if (!it.next().equals(open)) it.remove();
        send(Net.obj("type", "focus", "visible", visible));
        if (open != null) {
            loadHistory(open);
            markRead(open);
        }
        for (JSONObject waiting : new ArrayList<>(outbox)) if (send(waiting)) outbox.remove(waiting);
    }

    private void history(JSONObject m) {
        String key = m.optString("channel");
        List<JSONObject> got = new ArrayList<>();
        for (Object o : list(m.optJSONArray("messages"))) got.add((JSONObject) o);
        if (m.optBoolean("older")) {
            List<JSONObject> now = messages.get(key);
            if (now == null) return;
            now.addAll(0, got);
        } else {
            messages.put(key, got);
        }
        if (m.optBoolean("hasMore")) hasMore.add(key);
        else hasMore.remove(key);
    }

    private void message(JSONObject msg) {
        if (msg == null) return;
        String key = msg.optString("channel");
        boolean mine = msg.optString("userId").equals(myId());
        List<JSONObject> have = messages.get(key);
        if (have != null && find(key, msg.optString("id")) < 0) have.add(msg);
        if (isPersonal(key)) recent.put(key, msg.optLong("ts"));
        Map<String, Long> who = typing.get(key);
        if (who != null) who.remove(msg.optString("userId"));
        if (mine) return;
        if (key.equals(open) && visible) {
            markRead(key);
            return;
        }
        unread.add(key);
        if (!isBlocked(msg.optString("userId")) && (isPersonal(key) || mentionsMe(msg))) {
            Integer n = mentions.get(key);
            mentions.put(key, n == null ? 1 : n + 1);
        }
    }

    private boolean mentionsMe(JSONObject msg) {
        JSONObject reply = msg.optJSONObject("replyTo");
        if (reply != null && reply.optString("userId").equals(myId())) return true;
        if (me == null) return false;
        return Pattern.compile("@" + Pattern.quote(me.optString("username")) + "(?![a-z0-9_])", Pattern.CASE_INSENSITIVE).matcher(msg.optString("text")).find();
    }

    private int find(String channel, String id) {
        List<JSONObject> l = messages.get(channel);
        if (l != null) for (int i = l.size() - 1; i >= 0; i--) if (l.get(i).optString("id").equals(id)) return i;
        return -1;
    }

    private static void putById(Map<String, JSONObject> map, JSONObject o) {
        if (o != null) map.put(o.optString("id"), o);
    }

    private static void fill(Map<String, JSONObject> map, JSONArray a) {
        map.clear();
        for (Object o : list(a)) putById(map, (JSONObject) o);
    }

    private void setFriends(JSONArray a) {
        friends.clear();
        for (Object o : list(a)) friends.put(((JSONObject) o).optString("userId"), (JSONObject) o);
    }

    static List<Object> list(JSONArray a) {
        List<Object> out = new ArrayList<>();
        if (a != null) for (int i = 0; i < a.length(); i++) out.add(a.opt(i));
        return out;
    }

    // ----- things the screens ask for -----

    void loadHistory(String key) {
        send(Net.obj("type", "history", "channel", key));
    }

    boolean loadOlder(String key) {
        List<JSONObject> l = messages.get(key);
        return hasMore.contains(key) && l != null && !l.isEmpty()
                && send(Net.obj("type", "history", "channel", key, "before", l.get(0).optLong("ts")));
    }

    void markRead(String key) {
        clearUnread(key);
        send(Net.obj("type", "read", "channel", key));
    }

    private void clearUnread(String key) {
        unread.remove(key);
        mentions.remove(key);
    }

    String myId() {
        return me == null ? "" : me.optString("id");
    }

    boolean isBlocked(String userId) {
        return me != null && list(me.optJSONArray("blocked")).contains(userId);
    }

    static boolean isPersonal(String key) {
        return key.startsWith("dm:") || key.startsWith("g:");
    }

    String dmWith(String userId) {
        String a = myId();
        return a.compareTo(userId) < 0 ? "dm:" + a + ":" + userId : "dm:" + userId + ":" + a;
    }

    /** the other person in a DM */
    String dmOther(String key) {
        String[] p = key.split(":");
        return p.length < 3 ? "" : p[1].equals(myId()) ? p[2] : p[1];
    }

    static String str(JSONObject o, String key) {
        return o == null || o.isNull(key) ? "" : o.optString(key);
    }

    String nameOf(String userId) {
        JSONObject u = users.get(userId);
        if (u == null) return userId.startsWith("bot:") ? "Bot" : "Deleted User";
        String n = str(u, "displayName");
        return n.isEmpty() ? str(u, "username") : n;
    }

    /** the hub a channel is in, or null */
    JSONObject serverOf(String key) {
        for (JSONObject s : servers.values()) if (channelIn(s, key) != null) return s;
        return null;
    }

    static JSONObject channelIn(JSONObject server, String key) {
        for (Object o : list(server.optJSONArray("channels"))) if (((JSONObject) o).optString("key").equals(key)) return (JSONObject) o;
        return null;
    }

    boolean exists(String key) {
        if (key.equals(GLOBALS)) return true;
        if (key.startsWith("dm:")) return true;
        if (key.startsWith("g:")) return groups.containsKey(key.substring(2));
        return serverOf(key) != null;
    }

    String titleOf(String key) {
        if (key.equals(GLOBALS)) return "#globals";
        if (key.startsWith("dm:")) return nameOf(dmOther(key));
        if (key.startsWith("g:")) {
            JSONObject g = groups.get(key.substring(2));
            String name = str(g, "name");
            if (!name.isEmpty()) return name;
            StringBuilder b = new StringBuilder();
            if (g != null) {
                for (Object id : list(g.optJSONArray("members"))) {
                    if (id.equals(myId())) continue;
                    if (b.length() > 0) b.append(", ");
                    b.append(nameOf((String) id));
                }
            }
            return b.length() == 0 ? "Group chat" : b.toString();
        }
        JSONObject s = serverOf(key);
        return s == null ? "Chat" : "#" + str(channelIn(s, key), "name");
    }

    /** DMs and group chats, newest first */
    List<String> personalChats() {
        List<String> keys = new ArrayList<>(recent.keySet());
        for (JSONObject g : groups.values()) if (!keys.contains(g.optString("key"))) keys.add(g.optString("key"));
        Collections.sort(keys, (a, b) -> {
            long x = recent.containsKey(a) ? recent.get(a) : 0;
            long y = recent.containsKey(b) ? recent.get(b) : 0;
            return x == y ? 0 : x > y ? -1 : 1;
        });
        return keys;
    }

    List<String> typingIn(String key) {
        List<String> out = new ArrayList<>();
        Map<String, Long> who = typing.get(key);
        if (who != null) {
            for (Map.Entry<String, Long> e : who.entrySet()) {
                if (e.getValue() > System.currentTimeMillis() && !e.getKey().equals(myId()) && !isBlocked(e.getKey())) out.add(nameOf(e.getKey()));
            }
        }
        return out;
    }
}
