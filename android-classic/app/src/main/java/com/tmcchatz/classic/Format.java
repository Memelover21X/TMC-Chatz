package com.tmcchatz.classic;

import android.graphics.Typeface;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.BackgroundColorSpan;
import android.text.style.StyleSpan;
import android.text.style.TypefaceSpan;
import android.text.style.URLSpan;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The chat's **bold**, _italic_, `code` and links. */
final class Format {
    private static final Pattern TOKENS = Pattern.compile(
            "`([^`\\n]+)`" // 1 code
                    + "|(https?://[^\\s<>]+)" // 2 link
                    + "|\\*\\*(.+?)\\*\\*" // 3 bold
                    + "|(?<![A-Za-z0-9_])_([^_\\n]+)_(?![A-Za-z0-9_])" // 4 italic
                    + "|<(:[A-Za-z0-9_]{2,32}:)[A-Za-z0-9_-]{8,40}>"); // 5 a hub's own emoji, shown as :name:
    private static final Pattern EMOJI = Pattern.compile("<(:[A-Za-z0-9_]{2,32}:)[A-Za-z0-9_-]{8,40}>");

    private Format() { }

    static SpannableStringBuilder rich(String s) {
        SpannableStringBuilder out = new SpannableStringBuilder();
        Matcher m = TOKENS.matcher(s);
        int from = 0;
        while (m.find()) {
            out.append(s, from, m.start());
            from = m.end();
            int at = out.length();
            if (m.group(1) != null) {
                out.append(m.group(1));
                span(out, new TypefaceSpan("monospace"), at);
                span(out, new BackgroundColorSpan(0xff1e1f22), at);
            } else if (m.group(2) != null) {
                String url = m.group(2).replaceAll("[).,!?'\"*_]+$", "");
                from = m.start() + url.length();
                out.append(url);
                span(out, new URLSpan(url), at);
                m.region(from, s.length());
            } else if (m.group(3) != null) {
                out.append(rich(m.group(3)));
                span(out, new StyleSpan(Typeface.BOLD), at);
            } else if (m.group(4) != null) {
                out.append(rich(m.group(4)));
                span(out, new StyleSpan(Typeface.ITALIC), at);
            } else {
                out.append(m.group(5));
            }
        }
        return out.append(s, from, s.length());
    }

    /** one line without hub emoji codes, for replies and reactions */
    static String plain(String s) {
        return EMOJI.matcher(s).replaceAll("$1").replace('\n', ' ');
    }

    private static void span(SpannableStringBuilder b, Object what, int from) {
        b.setSpan(what, from, b.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    }
}
