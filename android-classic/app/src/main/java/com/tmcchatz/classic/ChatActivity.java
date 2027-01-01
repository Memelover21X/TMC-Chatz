package com.tmcchatz.classic;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Matrix;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.text.Editable;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextWatcher;
import android.text.format.DateUtils;
import android.text.method.LinkMovementMethod;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;

import okhttp3.HttpUrl;

/** One chat: its messages and the box to write in. */
public class ChatActivity extends Activity implements Chat.Listener {
    private static final int PICK_PHOTO = 1;
    private static final int MAX_UPLOAD = 8 * 1024 * 1024; // what the server takes without TMC Turbo
    private static final int PHOTO_SIZE = 1600;
    private static final long GROUP_MS = 5 * 60_000;

    private final Chat chat = Chat.get();
    private final Adapter adapter = new Adapter();
    private String channel;
    private ListView list;
    private TextView status, typing;
    private EditText input;
    private JSONObject replyingTo, editing;
    private boolean loadingOlder, uploading, askedRules;
    private long typingSent;
    private final Runnable refreshTyping = this::renderTyping;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        channel = getIntent().getStringExtra("channel");
        if (!Net.loggedIn() || channel == null) {
            finish();
            return;
        }
        setContentView(R.layout.activity_chat);
        if (getActionBar() != null) getActionBar().setDisplayHomeAsUpEnabled(true);
        status = (TextView) findViewById(R.id.status);
        typing = (TextView) findViewById(R.id.typing);
        input = (EditText) findViewById(R.id.input);
        list = (ListView) findViewById(R.id.list);
        list.setAdapter(adapter);
        // stay at the newest message when one arrives, unless you've scrolled up to read
        list.setTranscriptMode(ListView.TRANSCRIPT_MODE_NORMAL);
        list.setStackFromBottom(true);
        list.setOnScrollListener(new android.widget.AbsListView.OnScrollListener() {
            @Override public void onScrollStateChanged(android.widget.AbsListView v, int s) { }

            @Override
            public void onScroll(android.widget.AbsListView v, int first, int shown, int total) {
                if (first <= 3 && total > shown && !loadingOlder) loadingOlder = chat.loadOlder(channel);
            }
        });
        list.setOnItemLongClickListener((p, v, i, id) -> {
            menuFor(messages().get(i));
            return true;
        });
        findViewById(R.id.send).setOnClickListener(v -> send());
        findViewById(R.id.photo).setOnClickListener(v -> pickPhoto());
        findViewById(R.id.context_cancel).setOnClickListener(v -> {
            if (editing != null) input.setText("");
            setContext(null, null);
        });
        input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int n, int after) { }
            @Override public void onTextChanged(CharSequence s, int a, int before, int n) { }

            @Override
            public void afterTextChanged(Editable e) {
                long now = System.currentTimeMillis();
                if (e.length() == 0 || editing != null || now - typingSent < 4000) return;
                typingSent = now;
                chat.send(Net.obj("type", "typing", "channel", channel));
            }
        });
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (isFinishing()) return;
        if (!Net.loggedIn()) {
            finish();
            return;
        }
        chat.open = channel;
        chat.listen(this);
        if (chat.live) {
            loadingOlder = false;
            if (!chat.messages.containsKey(channel)) chat.loadHistory(channel);
            chat.markRead(channel);
        }
        render();
        askRules();
    }

    @Override
    protected void onStop() {
        super.onStop();
        chat.unlisten(this);
        if (channel != null && channel.equals(chat.open)) chat.open = null;
        Net.MAIN.removeCallbacks(refreshTyping);
    }

    private List<JSONObject> messages() {
        List<JSONObject> l = chat.messages.get(channel);
        return l == null ? Collections.<JSONObject>emptyList() : l;
    }

    @Override
    public void onChat(String type, JSONObject m) {
        switch (type) {
            case "logged_out":
                finish();
                return;
            case "ready":
            case "connection":
                loadingOlder = false;
                break;
            case "server_removed":
            case "group_removed":
            case "server":
                if (!chat.exists(channel)) {
                    toast("you can't see that chat any more");
                    finish();
                    return;
                }
                askRules();
                break;
            case "error": {
                toast(m.optString("text"));
                JSONObject restore = m.optJSONObject("restore"); // not sent: give the words back
                if (restore != null && restore.optString("channel").equals(channel) && input.length() == 0) {
                    input.setText(restore.optString("text"));
                    input.setSelection(input.length());
                }
                return;
            }
            case "typing":
                if (m.optString("channel").equals(channel)) renderTyping();
                return;
            case "history":
                if (!m.optString("channel").equals(channel)) return;
                if (m.optBoolean("older")) {
                    // keep the message you were looking at in the same place
                    JSONArray added = m.optJSONArray("messages");
                    int at = list.getFirstVisiblePosition();
                    View top = list.getChildAt(0);
                    int offset = top == null ? 0 : top.getTop();
                    adapter.notifyDataSetChanged();
                    list.setSelectionFromTop(at + (added == null ? 0 : added.length()), offset);
                    loadingOlder = false;
                } else {
                    render();
                    toBottom();
                }
                return;
            case "message": {
                JSONObject msg = m.optJSONObject("message");
                if (msg == null || !msg.optString("channel").equals(channel)) return;
                render();
                if (msg.optString("userId").equals(chat.myId())) toBottom();
                return;
            }
            default:
                break;
        }
        render();
    }

    private void toBottom() {
        list.setSelection(adapter.getCount() - 1);
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private void render() {
        setTitle(chat.titleOf(channel));
        boolean loaded = chat.messages.containsKey(channel);
        status.setVisibility(chat.live && loaded && !uploading ? View.GONE : View.VISIBLE);
        status.setText(uploading ? "Sending your photo…" : getString(chat.live ? R.string.loading : R.string.connecting));
        adapter.notifyDataSetChanged();
        renderTyping();
    }

    private void renderTyping() {
        Net.MAIN.removeCallbacks(refreshTyping);
        List<String> who = chat.typingIn(channel);
        typing.setText(who.isEmpty() ? "" : who.size() == 1 ? who.get(0) + " is typing…" : who.size() + " people are typing…");
        if (!who.isEmpty()) Net.MAIN.postDelayed(refreshTyping, 2000);
    }

    /** some hubs want you to accept their rules before you can talk */
    private void askRules() {
        final JSONObject s = chat.serverOf(channel);
        if (s == null || askedRules || s.optBoolean("acceptedRules", true)) return;
        askedRules = true;
        StringBuilder rules = new StringBuilder();
        JSONObject w = s.optJSONObject("welcome");
        int n = 1;
        if (w != null) for (Object r : Chat.list(w.optJSONArray("rules"))) rules.append(n++).append(". ").append(r).append("\n\n");
        new AlertDialog.Builder(this).setTitle(s.optString("name") + ": rules").setMessage(rules.toString().trim())
                .setPositiveButton("Accept", (d, x) -> chat.sendWhenLive(Net.obj("type", "accept_rules", "id", s.optString("id"))))
                .setNegativeButton("Not now", null).show();
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        if (item.getItemId() != android.R.id.home) return super.onOptionsItemSelected(item);
        finish();
        return true;
    }

    // ----- writing -----

    private void send() {
        String text = input.getText().toString().trim();
        if (text.isEmpty()) return;
        JSONObject m = editing != null
                ? Net.obj("type", "edit", "id", editing.optString("id"), "text", text)
                : Net.obj("type", "send", "channel", channel, "text", text);
        if (editing == null && replyingTo != null) put(m, "replyTo", replyingTo.optString("id"));
        if (!chat.send(m)) {
            toast("not connected right now, try again in a moment");
            return;
        }
        setContext(null, null);
        input.setText("");
        typingSent = 0;
    }

    private static void put(JSONObject o, String key, Object value) {
        try {
            o.put(key, value);
        } catch (org.json.JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }

    /** start replying to or editing a message (or stop, with nulls) */
    private void setContext(JSONObject reply, JSONObject edit) {
        replyingTo = reply;
        editing = edit;
        findViewById(R.id.context_row).setVisibility(reply == null && edit == null ? View.GONE : View.VISIBLE);
        ((TextView) findViewById(R.id.context_text)).setText(edit != null ? "Editing your message" : reply != null ? "Replying to " + authorOf(reply) : "");
        if (edit != null) {
            input.setText(edit.optString("text"));
            input.setSelection(input.length());
        }
        if (reply != null || edit != null) input.requestFocus();
    }

    private void menuFor(final JSONObject m) {
        final List<String> names = new ArrayList<>();
        final List<Runnable> actions = new ArrayList<>();
        final String id = m.optString("id");
        final String text = m.optString("text");
        boolean mine = m.optString("userId").equals(chat.myId());
        names.add("Reply");
        actions.add(() -> setContext(m, null));
        names.add("React");
        actions.add(() -> {
            final String[] all = chat.quickReactions.toArray(new String[0]);
            new AlertDialog.Builder(this).setItems(all, (d, i) -> live(Net.obj("type", "react", "id", id, "emoji", all[i]))).show();
        });
        if (!text.isEmpty()) {
            names.add("Copy text");
            actions.add(() -> {
                ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("message", text));
                toast("copied");
            });
        }
        if (mine && m.optString("kind").equals("text") && !text.isEmpty()) {
            names.add("Edit");
            actions.add(() -> setContext(null, m));
        }
        if (mine) {
            names.add("Delete");
            actions.add(() -> new AlertDialog.Builder(this).setMessage("Delete this message?")
                    .setPositiveButton("Delete", (d, w) -> live(Net.obj("type", "delete", "id", id)))
                    .setNegativeButton(R.string.cancel, null).show());
        }
        new AlertDialog.Builder(this).setItems(names.toArray(new String[0]), (d, i) -> actions.get(i).run()).show();
    }

    private void live(JSONObject m) {
        if (!chat.send(m)) toast("not connected right now, try again in a moment");
    }

    // ----- photos -----

    private void pickPhoto() {
        if (uploading) return;
        Intent i = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
        try {
            startActivityForResult(Intent.createChooser(i, getString(R.string.photo)), PICK_PHOTO);
        } catch (ActivityNotFoundException e) {
            toast("there's no app on this phone for choosing photos");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK_PHOTO || result != RESULT_OK || data == null || data.getData() == null) return;
        final Uri uri = data.getData();
        new AlertDialog.Builder(this).setMessage("Send this photo to " + chat.titleOf(channel) + "?")
                .setPositiveButton(R.string.send, (d, w) -> upload(uri))
                .setNegativeButton(R.string.cancel, null).show();
    }

    private void upload(final Uri uri) {
        uploading = true;
        render();
        new Thread(() -> {
            byte[] bytes = null;
            String mime = "image/jpeg";
            int[] size = new int[2];
            try {
                byte[] raw = read(uri);
                if (raw.length > 3 && raw[0] == 'G' && raw[1] == 'I' && raw[2] == 'F') {
                    bytes = raw; // keep GIFs moving
                    mime = "image/gif";
                    android.graphics.BitmapFactory.Options o = new android.graphics.BitmapFactory.Options();
                    o.inJustDecodeBounds = true;
                    android.graphics.BitmapFactory.decodeByteArray(raw, 0, raw.length, o);
                    size[0] = o.outWidth;
                    size[1] = o.outHeight;
                } else {
                    bytes = shrink(raw, rotation(uri), size);
                }
            } catch (Exception | OutOfMemoryError e) {
                android.util.Log.w("TMCClassic", "couldn't read the photo", e);
            }
            final byte[] body = bytes;
            final String type = mime;
            Net.MAIN.post(() -> uploadBytes(body, type, size));
        }).start();
    }

    private void uploadBytes(byte[] body, String mime, int[] size) {
        if (body == null || body.length > MAX_UPLOAD) {
            uploading = false;
            render();
            toast(body == null ? "couldn't open that photo" : "that file is over 8 MB");
            return;
        }
        HttpUrl url = Net.url("/api/attachments").newBuilder()
                .addQueryParameter("channel", channel)
                .addQueryParameter("name", mime.equals("image/gif") ? "image.gif" : "photo.jpg")
                .addQueryParameter("w", String.valueOf(size[0]))
                .addQueryParameter("h", String.valueOf(size[1])).build();
        Net.upload(url, mime, body, (data, error) -> {
            uploading = false;
            if (error == null) {
                chat.sendWhenLive(Net.obj("type", "send", "channel", channel, "text", "", "attachments", new JSONArray().put(data.optString("id"))));
            } else {
                toast(error);
            }
            render();
        });
    }

    private byte[] read(Uri uri) throws IOException {
        InputStream in = getContentResolver().openInputStream(uri);
        if (in == null) throw new IOException("no data");
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            for (int n; (n = in.read(buf)) > 0; ) {
                out.write(buf, 0, n);
                if (out.size() > 40 * 1024 * 1024) throw new IOException("too big");
            }
            return out.toByteArray();
        } finally {
            in.close();
        }
    }

    private static byte[] shrink(byte[] raw, int degrees, int[] size) throws IOException {
        Bitmap b = Images.decode(raw, PHOTO_SIZE);
        if (b == null) throw new IOException("not a picture");
        float scale = Math.min(1f, (float) PHOTO_SIZE / Math.max(b.getWidth(), b.getHeight()));
        if (scale < 1 || degrees != 0) {
            Matrix m = new Matrix();
            m.postScale(scale, scale);
            m.postRotate(degrees);
            b = Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
        }
        size[0] = b.getWidth();
        size[1] = b.getHeight();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        // see-through pictures stay see-through
        if (!b.compress(b.hasAlpha() ? Bitmap.CompressFormat.PNG : Bitmap.CompressFormat.JPEG, 85, out)) throw new IOException("couldn't save");
        return out.toByteArray();
    }

    /** cameras save photos sideways and note which way is up */
    private int rotation(Uri uri) {
        Cursor c = null;
        try {
            c = getContentResolver().query(uri, new String[]{MediaStore.Images.ImageColumns.ORIENTATION}, null, null, null);
            return c != null && c.moveToFirst() ? c.getInt(0) : 0;
        } catch (RuntimeException e) {
            return 0; // this app doesn't say
        } finally {
            if (c != null) c.close();
        }
    }

    private void viewPhoto(String url) {
        Dialog d = new Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        ImageView v = new ImageView(this);
        v.setScaleType(ImageView.ScaleType.FIT_CENTER);
        v.setOnClickListener(x -> d.dismiss());
        d.setContentView(v);
        d.show();
        Images.load(v, url, Math.max(getResources().getDisplayMetrics().widthPixels, getResources().getDisplayMetrics().heightPixels), false, () -> {
            d.dismiss();
            toast("couldn't load that picture");
        });
    }

    // ----- showing messages -----

    private String authorOf(JSONObject m) {
        String hook = Chat.str(m.optJSONObject("webhook"), "name");
        return hook.isEmpty() ? chat.nameOf(m.optString("userId")) : hook;
    }

    private String avatarOf(JSONObject m) {
        JSONObject hook = m.optJSONObject("webhook");
        String a = Chat.str(hook != null ? hook : chat.users.get(m.optString("userId")), "avatar");
        return a.startsWith("/") ? a : "";
    }

    private CharSequence bodyOf(JSONObject m) {
        if (chat.isBlocked(m.optString("userId"))) return grey("Message from someone you blocked");
        SpannableStringBuilder b = new SpannableStringBuilder();
        if (m.optString("kind").equals("action")) b.append(authorOf(m)).append(" ");
        JSONObject poll = m.optJSONObject("poll");
        if (poll != null) b.append("📊 ");
        b.append(Format.rich(m.optString("text")));
        if (poll != null) {
            JSONObject votes = poll.optJSONObject("votes");
            for (Object o : Chat.list(poll.optJSONArray("options"))) {
                JSONObject opt = (JSONObject) o;
                JSONArray who = votes == null ? null : votes.optJSONArray(opt.optString("id"));
                b.append("\n• ").append(opt.optString("text")).append(": ").append(String.valueOf(who == null ? 0 : who.length()));
            }
        }
        // cards from the chat's own bots (like TMC Updates), and the titles of linked pages
        JSONObject embed = m.optJSONObject("embed");
        String title = Chat.str(embed, "title");
        if (!title.isEmpty()) {
            if (b.length() > 0) b.append("\n");
            int at = b.length();
            b.append(title);
            b.setSpan(new StyleSpan(Typeface.BOLD), at, b.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            if (embed.optBoolean("card")) b.append("\n").append(Format.rich(Chat.str(embed, "description")));
        }
        for (Object o : Chat.list(m.optJSONArray("attachments"))) {
            JSONObject a = (JSONObject) o;
            String mime = a.optString("mime");
            if (mime.startsWith("image/")) continue;
            String name = Chat.str(a, "name");
            if (b.length() > 0) b.append("\n");
            b.append(grey(mime.startsWith("audio/") ? "🎤 Voice or sound message" : mime.startsWith("video/") ? "🎬 Video" : "📎 " + (name.isEmpty() ? "File" : name)));
        }
        if (!m.isNull("edited") && b.length() > 0) b.append(grey(" (edited)"));
        return b;
    }

    private CharSequence grey(String s) {
        SpannableStringBuilder b = new SpannableStringBuilder(s);
        b.setSpan(new ForegroundColorSpan(getResources().getColor(R.color.muted)), 0, b.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return b;
    }

    private static String reactionsOf(JSONObject m) {
        JSONObject r = m.optJSONObject("reactions");
        StringBuilder b = new StringBuilder();
        if (r != null) {
            for (Iterator<String> it = r.keys(); it.hasNext(); ) {
                String e = it.next();
                JSONArray who = r.optJSONArray(e);
                if (b.length() > 0) b.append("   ");
                b.append(Format.plain(e)).append(" ").append(who == null ? 0 : who.length());
            }
        }
        return b.toString();
    }

    private static void textOrHide(TextView v, CharSequence s) {
        v.setText(s);
        v.setVisibility(s.length() == 0 ? View.GONE : View.VISIBLE);
    }

    private final class Adapter extends BaseAdapter {
        @Override public int getCount() { return messages().size(); }
        @Override public Object getItem(int i) { return messages().get(i); }
        @Override public long getItemId(int i) { return i; }

        @Override
        public View getView(int i, View v, ViewGroup parent) {
            if (v == null) v = getLayoutInflater().inflate(R.layout.row_message, parent, false);
            final JSONObject m = messages().get(i);
            JSONObject before = i > 0 ? messages().get(i - 1) : null;
            JSONObject reply = m.optJSONObject("replyTo");
            long ts = m.optLong("ts");
            // messages in a row from one person share a heading
            boolean first = before == null || reply != null || !authorOf(before).equals(authorOf(m))
                    || !before.optString("userId").equals(m.optString("userId")) || ts - before.optLong("ts") > GROUP_MS;
            v.setPadding(v.getPaddingLeft(), Images.px(v, first ? 10 : 1), v.getPaddingRight(), v.getPaddingBottom());

            ImageView avatar = (ImageView) v.findViewById(R.id.avatar);
            avatar.setVisibility(first ? View.VISIBLE : View.INVISIBLE);
            avatar.getLayoutParams().height = first ? Images.px(v, 36) : 1;
            if (first) Images.avatar(avatar, avatarOf(m), authorOf(m), Images.px(v, 36));

            SpannableStringBuilder head = new SpannableStringBuilder();
            if (first) {
                head.append(authorOf(m)).append("  ");
                int at = head.length();
                head.append(grey(DateUtils.isToday(ts) ? DateUtils.formatDateTime(ChatActivity.this, ts, DateUtils.FORMAT_SHOW_TIME)
                        : DateUtils.formatDateTime(ChatActivity.this, ts, DateUtils.FORMAT_SHOW_TIME | DateUtils.FORMAT_SHOW_DATE | DateUtils.FORMAT_ABBREV_MONTH)));
                head.setSpan(new RelativeSizeSpan(.8f), at, head.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            textOrHide((TextView) v.findViewById(R.id.author), head);

            String quoted = "";
            if (reply != null) {
                String who = reply.optString("userId");
                quoted = reply.optBoolean("missing") ? "↪ a deleted message" : chat.isBlocked(who) ? "↪ someone you blocked"
                        : "↪ " + chat.nameOf(who) + ": " + (Chat.str(reply, "text").isEmpty() ? "a file" : Format.plain(reply.optString("text")));
            }
            textOrHide((TextView) v.findViewById(R.id.reply), quoted);

            TextView text = (TextView) v.findViewById(R.id.text);
            textOrHide(text, bodyOf(m));
            text.setMovementMethod(LinkMovementMethod.getInstance());
            // link text swallows long presses, so it needs its own
            text.setOnLongClickListener(x -> {
                menuFor(m);
                return true;
            });

            images((LinearLayout) v.findViewById(R.id.images), m);
            textOrHide((TextView) v.findViewById(R.id.reactions), reactionsOf(m));
            return v;
        }

        private void images(LinearLayout box, JSONObject m) {
            box.removeAllViews();
            if (chat.isBlocked(m.optString("userId"))) return;
            for (Object o : Chat.list(m.optJSONArray("attachments"))) {
                JSONObject a = (JSONObject) o;
                if (a.optString("mime").startsWith("image/")) image(box, m, a.optString("url"), a.optInt("w"), a.optInt("h"), 220);
            }
            String sticker = Chat.str(m.optJSONObject("sticker"), "id");
            if (!sticker.isEmpty()) image(box, m, "/api/media/" + sticker, 1, 1, 120);
        }

        private void image(LinearLayout box, final JSONObject m, final String url, int w, int h, int maxDp) {
            int max = Images.px(box, maxDp);
            // known size: save the space now, so the list doesn't jump when the picture arrives
            float scale = w > 0 && h > 0 ? (float) max / Math.max(w, h) : 0;
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                    scale == 0 ? max : Math.max(1, Math.round(w * scale)), scale == 0 ? max : Math.max(1, Math.round(h * scale)));
            p.topMargin = Images.px(box, 4);
            final ImageView v = new ImageView(ChatActivity.this);
            v.setLayoutParams(p);
            v.setScaleType(ImageView.ScaleType.FIT_CENTER);
            v.setBackgroundColor(0x22000000);
            v.setContentDescription("Picture");
            v.setOnClickListener(x -> viewPhoto(url));
            v.setOnLongClickListener(x -> {
                menuFor(m);
                return true;
            });
            box.addView(v);
            Images.load(v, url, max, false, () -> v.setImageResource(android.R.drawable.ic_menu_report_image));
        }
    }
}
