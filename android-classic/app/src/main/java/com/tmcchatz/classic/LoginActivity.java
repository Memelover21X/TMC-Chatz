package com.tmcchatz.classic;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.TextView;

import org.json.JSONObject;

/** Log in (with 2FA) or create an account. */
public class LoginActivity extends Activity {
    private EditText username, password, displayName, invite, code;
    private TextView error, toggle;
    private Button submit;
    private boolean signingUp, inviteNeeded, busy;
    private String ticket; // set while we wait for a 2FA code

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        setContentView(R.layout.activity_login);
        username = (EditText) findViewById(R.id.username);
        password = (EditText) findViewById(R.id.password);
        password.setTypeface(android.graphics.Typeface.DEFAULT); // password boxes use a typewriter font otherwise
        displayName = (EditText) findViewById(R.id.display_name);
        invite = (EditText) findViewById(R.id.invite);
        code = (EditText) findViewById(R.id.code);
        error = (TextView) findViewById(R.id.error);
        toggle = (TextView) findViewById(R.id.toggle);
        submit = (Button) findViewById(R.id.submit);
        submit.setOnClickListener(v -> submit());
        toggle.setOnClickListener(v -> {
            if (busy) return;
            if (ticket != null) ticket = null; // "back" from the code step
            else signingUp = !signingUp;
            showError(null);
            render();
        });
        Net.get("/api/config", (data, err) -> {
            if (data != null) inviteNeeded = data.optBoolean("inviteRequired");
            render();
        });
        render();
    }

    private void render() {
        boolean codeStep = ticket != null;
        show(username, !codeStep);
        show(password, !codeStep);
        show(displayName, signingUp && !codeStep);
        show(invite, signingUp && inviteNeeded && !codeStep);
        show(code, codeStep);
        submit.setText(signingUp ? R.string.sign_up : R.string.log_in);
        submit.setEnabled(!busy);
        toggle.setText(codeStep ? R.string.cancel : signingUp ? R.string.to_log_in : R.string.to_sign_up);
    }

    private static void show(View v, boolean on) {
        v.setVisibility(on ? View.VISIBLE : View.GONE);
    }

    private void showError(String text) {
        error.setText(text);
        show(error, text != null);
    }

    private static String text(EditText e) {
        return e.getText().toString();
    }

    private void submit() {
        if (busy) return;
        busy = true;
        showError(null);
        render();
        if (ticket != null) {
            Net.post("/api/login/2fa", Net.obj("ticket", ticket, "code", text(code)), this::answered);
        } else if (signingUp) {
            Net.post("/api/register", Net.obj("username", text(username).trim(), "password", text(password),
                    "displayName", text(displayName).trim(), "invite", text(invite).trim()), this::answered);
        } else {
            Net.post("/api/login", Net.obj("username", text(username).trim(), "password", text(password)), this::answered);
        }
    }

    private void answered(JSONObject data, String err) {
        if (isFinishing()) return;
        busy = false;
        if (err == null && data.optBoolean("twoFactor")) {
            ticket = data.optString("ticket");
            code.setText("");
            render();
            code.requestFocus();
        } else if (err == null && Net.loggedIn()) {
            Chat.get().connect();
            startActivity(new Intent(this, MainActivity.class));
            finish();
        } else {
            showError(err != null ? err : "that didn't work, try again");
            // the code step can run out of time or tries: start again
            if (ticket != null && err != null && err.contains("log in again")) ticket = null;
            render();
        }
    }
}
