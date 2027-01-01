package com.tmcchatz.classic;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputType;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.ListView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** The list of chats, and the list of friends. */
public class MainActivity extends Activity implements Chat.Listener {
    private final Chat chat = Chat.get();
    private final List<Row> rows = new ArrayList<>();
    private final Adapter adapter = new Adapter();
    private boolean friendsTab;
    private TextView tabChats, tabFriends, status;
    private EditText addName;

    /** one line of either list: a heading (key and userId both null), a chat, or a person */
    private static final class Row {
        String title, subtitle = "", image = "", key, userId, friendStatus = "";

        Row(String title) {
            this.title = title;
        }
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (!Net.loggedIn()) {
            toLogin();
            return;
        }
        setContentView(R.layout.activity_main);
        tabChats = (TextView) findViewById(R.id.tab_chats);
        tabFriends = (TextView) findViewById(R.id.tab_friends);
        status = (TextView) findViewById(R.id.status);
        addName = (EditText) findViewById(R.id.add_name);
        ListView list = (ListView) findViewById(R.id.list);
        list.setAdapter(adapter);
        list.setOnItemClickListener((p, v, i, id) -> tapped(rows.get(i)));
        list.setOnItemLongClickListener((p, v, i, id) -> held(rows.get(i)));
        tabChats.setOnClickListener(v -> tab(false));
        tabFriends.setOnClickListener(v -> tab(true));
        findViewById(R.id.add).setOnClickListener(v -> addFriend());
        addName.setOnEditorActionListener((v, action, e) -> {
            if (action != EditorInfo.IME_ACTION_SEND) return false;
            addFriend();
            return true;
        });
        tab(b != null && b.getBoolean("friends"));
    }

    @Override
    protected void onSaveInstanceState(Bundle b) {
        super.onSaveInstanceState(b);
        b.putBoolean("friends", friendsTab);
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (isFinishing()) return;
        if (!Net.loggedIn()) {
            toLogin();
            return;
        }
        chat.listen(this);
        render();
    }

    @Override
    protected void onStop() {
        super.onStop();
        chat.unlisten(this);
    }

    private void toLogin() {
        startActivity(new Intent(this, LoginActivity.class));
        finish();
    }

    @Override
    public void onChat(String type, JSONObject m) {
        switch (type) {
            case "logged_out":
                toLogin();
                return;
            case "friend_result":
                if (m.optBoolean("ok")) addName.setText("");
                toast(m.optString("text"));
                return;
            case "error":
                toast(m.optString("text"));
                return;
            case "open":
                openChat(m.optString("channel"));
                return;
            case "typing":
            case "history":
            case "reactions":
                return;
            default:
                render();
        }
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private void tab(boolean friends) {
        friendsTab = friends;
        tabChats.setSelected(!friends);
        tabFriends.setSelected(friends);
        findViewById(R.id.add_row).setVisibility(friends ? View.VISIBLE : View.GONE);
        render();
    }

    private void render() {
        status.setVisibility(chat.live ? View.GONE : View.VISIBLE);
        rows.clear();
        if (chat.me != null) {
            if (friendsTab) friendRows();
            else chatRows();
            int asks = 0;
            for (JSONObject f : chat.friends.values()) if (f.optString("status").equals("incoming")) asks++;
            tabFriends.setText(getString(R.string.friends) + (asks > 0 ? " (" + asks + ")" : ""));
        }
        adapter.notifyDataSetChanged();
    }

    private void chatRow(String key, String image, String subtitle) {
        Row r = new Row(chat.titleOf(key));
        r.key = key;
        r.image = image;
        r.subtitle = subtitle;
        rows.add(r);
    }

    private void chatRows() {
        chatRow(Chat.GLOBALS, "", "Everyone on TMC Chatz");
        List<String> personal = chat.personalChats();
        if (!personal.isEmpty()) rows.add(new Row("DIRECT MESSAGES"));
        for (String key : personal) {
            boolean dm = key.startsWith("dm:");
            JSONObject other = dm ? chat.users.get(chat.dmOther(key)) : null;
            chatRow(key, Chat.str(other, "avatar"), dm ? presence(other) : "Group chat");
        }
        for (JSONObject s : chat.servers.values()) {
            rows.add(new Row(s.optString("name")));
            for (Object o : Chat.list(s.optJSONArray("channels"))) {
                JSONObject c = (JSONObject) o;
                String type = c.optString("type");
                if (type.equals("voice") || type.equals("forum")) continue; // need the full app
                chatRow(c.optString("key"), "", Chat.str(c, "topic"));
            }
        }
    }

    private void friendRows() {
        friendSection("incoming", "FRIEND REQUESTS");
        friendSection("friends", "FRIENDS");
        friendSection("outgoing", "WAITING FOR AN ANSWER");
        if (rows.isEmpty()) rows.add(new Row("No friends yet. Add someone by their username!"));
    }

    private void friendSection(String wanted, String heading) {
        boolean first = true;
        for (JSONObject f : chat.friends.values()) {
            if (!f.optString("status").equals(wanted)) continue;
            if (first) rows.add(new Row(heading));
            first = false;
            String id = f.optString("userId");
            JSONObject u = chat.users.get(id);
            Row r = new Row(chat.nameOf(id));
            r.userId = id;
            r.friendStatus = wanted;
            r.image = Chat.str(u, "avatar");
            r.subtitle = wanted.equals("friends") ? presence(u) : "@" + Chat.str(u, "username");
            rows.add(r);
        }
    }

    private static String presence(JSONObject u) {
        String custom = Chat.str(u, "customStatus");
        String p = Chat.str(u, "presence");
        String label = p.equals("online") ? "Online" : p.equals("idle") ? "Idle" : p.equals("dnd") ? "Do Not Disturb" : "Offline";
        return custom.isEmpty() ? label : label + " · " + custom;
    }

    private void tapped(Row r) {
        if (r.key != null) openChat(r.key);
        else if (r.friendStatus.equals("friends")) openChat(chat.dmWith(r.userId));
        else if (r.userId != null) held(r);
    }

    private boolean held(Row r) {
        if (r.userId == null || r.friendStatus.equals("incoming")) return false;
        boolean friend = r.friendStatus.equals("friends");
        new AlertDialog.Builder(this)
                .setMessage(friend ? "Remove " + r.title + " from your friends?" : "Cancel your friend request to " + r.title + "?")
                .setPositiveButton(friend ? "Remove" : "Cancel request", (d, w) -> tellServer(Net.obj("type", "friend_remove", "userId", r.userId)))
                .setNegativeButton("Keep", null)
                .show();
        return true;
    }

    private void openChat(String key) {
        startActivity(new Intent(this, ChatActivity.class).putExtra("channel", key));
    }

    private boolean tellServer(JSONObject m) {
        boolean ok = chat.send(m);
        if (!ok) toast("not connected right now, try again in a moment");
        return ok;
    }

    private void addFriend() {
        String name = addName.getText().toString().trim();
        if (!name.isEmpty()) tellServer(Net.obj("type", "friend_request", "username", name));
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        getMenuInflater().inflate(R.menu.main, menu);
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        if (item.getItemId() == R.id.join) {
            final EditText code = new EditText(this);
            code.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
            code.setHint("Invite link or code");
            new AlertDialog.Builder(this).setTitle(R.string.join_hub).setView(code)
                    .setPositiveButton("Join", (d, w) -> {
                        // an invite link ends with its code
                        String t = code.getText().toString().trim().replaceAll("/+$", "");
                        t = t.substring(t.lastIndexOf('/') + 1);
                        if (!t.isEmpty()) tellServer(Net.obj("type", "server_join", "code", t));
                    })
                    .setNegativeButton(R.string.cancel, null).show();
            return true;
        }
        if (item.getItemId() == R.id.logout) {
            new AlertDialog.Builder(this).setMessage("Log out of TMC Chatz on this phone?")
                    .setPositiveButton(R.string.log_out, (d, w) -> chat.logOut())
                    .setNegativeButton(R.string.cancel, null).show();
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    private final class Adapter extends BaseAdapter {
        @Override public int getCount() { return rows.size(); }
        @Override public Object getItem(int i) { return rows.get(i); }
        @Override public long getItemId(int i) { return i; }
        @Override public int getViewTypeCount() { return 2; }
        @Override public boolean areAllItemsEnabled() { return false; }
        @Override public boolean isEnabled(int i) { return getItemViewType(i) == 1; }

        @Override
        public int getItemViewType(int i) {
            Row r = rows.get(i);
            return r.key == null && r.userId == null ? 0 : 1;
        }

        @Override
        public View getView(int i, View v, ViewGroup parent) {
            final Row r = rows.get(i);
            boolean heading = getItemViewType(i) == 0;
            if (v == null) v = getLayoutInflater().inflate(heading ? R.layout.row_header : R.layout.row_chat, parent, false);
            if (heading) {
                ((TextView) v).setText(r.title);
                return v;
            }
            boolean unread = r.key != null && chat.unread.contains(r.key);
            TextView title = (TextView) v.findViewById(R.id.title);
            title.setText(r.title);
            title.setTypeface(null, unread ? Typeface.BOLD : Typeface.NORMAL);
            title.setTextColor(getResources().getColor(unread ? R.color.text_strong : R.color.text));
            TextView subtitle = (TextView) v.findViewById(R.id.subtitle);
            subtitle.setText(r.subtitle);
            subtitle.setVisibility(r.subtitle.isEmpty() ? View.GONE : View.VISIBLE);
            ImageView icon = (ImageView) v.findViewById(R.id.icon);
            Images.avatar(icon, r.image, r.title, Images.px(icon, 36));

            Integer n = r.key == null ? null : chat.mentions.get(r.key);
            TextView badge = (TextView) v.findViewById(R.id.badge);
            badge.setVisibility(n == null ? View.GONE : View.VISIBLE);
            badge.setText(n == null ? "" : n > 99 ? "99+" : String.valueOf(n));

            boolean asks = r.friendStatus.equals("incoming");
            View yes = v.findViewById(R.id.yes), no = v.findViewById(R.id.no);
            yes.setVisibility(asks ? View.VISIBLE : View.GONE);
            no.setVisibility(asks ? View.VISIBLE : View.GONE);
            yes.setOnClickListener(x -> tellServer(Net.obj("type", "friend_accept", "userId", r.userId)));
            no.setOnClickListener(x -> tellServer(Net.obj("type", "friend_remove", "userId", r.userId)));
            return v;
        }
    }
}
