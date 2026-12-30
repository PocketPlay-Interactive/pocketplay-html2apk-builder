package com.nativeadscreen;

import android.app.Activity;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.GradientDrawable;
import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ObjectAnimator;
import android.view.animation.LinearInterpolator;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.ads.mobile.sdk.common.AdChoicesPlacement;
import com.google.android.libraries.ads.mobile.sdk.common.AdChoicesView;
import com.google.android.libraries.ads.mobile.sdk.common.LoadAdError;
import com.google.android.libraries.ads.mobile.sdk.nativead.MediaView;
import com.google.android.libraries.ads.mobile.sdk.nativead.NativeAd;
import com.google.android.libraries.ads.mobile.sdk.nativead.NativeAdLoader;
import com.google.android.libraries.ads.mobile.sdk.nativead.NativeAdLoaderCallback;
import com.google.android.libraries.ads.mobile.sdk.nativead.NativeAdRequest;
import com.google.android.libraries.ads.mobile.sdk.nativead.NativeAdView;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Full-screen native ad drawn with our own layout (not the stock banner/interstitial look).
 *
 *   NativeAdScreen.load({ slot, adId })        -> loads one native ad into a named slot ("main" if omitted)
 *   NativeAdScreen.show({ slots, skipAfter })  -> shows the loaded ads of `slots` one after another on the same screen.
 *                                                 For each ad a time bar runs along the top for `skipAfter` seconds, then a
 *                                                 round X appears; tapping X moves to the next ad, or closes after the last.
 *                                                 Resolves when the last X is tapped. Slots that are not loaded are skipped.
 *   NativeAdScreen.isReady({ slot })           -> { ready: boolean }
 *
 * Policy rules kept on purpose: the "Ad" label and the AdChoices icon are always visible, the headline, media,
 * icon and call-to-action are registered with the SDK (so impressions and clicks count), and the close button
 * is only delayed by the time bar, never hidden, tiny or disguised. It must be easy to hit (44dp) and must not
 * sit on top of the AdChoices icon (AdChoices is top-left, X is top-right).
 * Call AdMob.initialize() (from the AdMob plugin) before load().
 */
@CapacitorPlugin(name = "NativeAdScreen")
public class NativeAdScreenPlugin extends Plugin {

    private final Map<String, NativeAd> ads = new HashMap<>();   // loaded and waiting, by slot name
    private final Set<String> loading = new HashSet<>();          // slots with a request in flight
    private FrameLayout overlay;         // currently displayed screen
    private PluginCall showCall;
    private ObjectAnimator progress;     // the time bar

    @PluginMethod
    public void isReady(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ready", ads.containsKey(call.getString("slot", "main")));
        call.resolve(r);
    }

    @PluginMethod
    public void load(final PluginCall call) {
        final String adId = call.getString("adId");
        final String slot = call.getString("slot", "main");
        if (adId == null || adId.isEmpty()) { call.reject("adId is required"); return; }
        if (ads.containsKey(slot)) { call.resolve(); return; }
        if (!loading.add(slot)) { call.reject("Slot '" + slot + "' is already loading"); return; }
        NativeAdRequest request = new NativeAdRequest.Builder(adId, Collections.singletonList(NativeAd.NativeAdType.NATIVE))
            .setAdChoicesPlacement(AdChoicesPlacement.TOP_LEFT)
            .build();
        NativeAdLoader.load(request, new NativeAdLoaderCallback() {
            @Override public void onNativeAdLoaded(NativeAd nativeAd) {
                loading.remove(slot);
                ads.put(slot, nativeAd);
                call.resolve();
            }
            @Override public void onAdFailedToLoad(LoadAdError error) {
                loading.remove(slot);
                call.reject(error.getMessage(), Integer.toString(error.getCode().getValue()));
            }
        });
    }

    @PluginMethod
    public void show(final PluginCall call) {
        final Activity activity = getActivity();
        if (overlay != null) { call.reject("A native ad is already showing"); return; }
        // Slots to show, in order. Missing ones are skipped; an ad can be shown only once, so it leaves the map here.
        final List<String> wanted = new ArrayList<>();
        com.getcapacitor.JSArray arr = call.getArray("slots");
        if (arr != null) for (int i = 0; i < arr.length(); i++) wanted.add(arr.optString(i));
        else wanted.add("main");
        final List<NativeAd> list = new ArrayList<>();
        for (String s : wanted) { NativeAd n = ads.remove(s); if (n != null) list.add(n); }
        if (list.isEmpty()) { call.reject("No native ad loaded"); return; }
        final int skipAfter = call.getInt("skipAfter", 5);
        showCall = call;
        activity.runOnUiThread(() -> {
            // Overlay covering the whole window, content kept clear of the status bar / cutout / gesture bar
            final FrameLayout root = new FrameLayout(activity);
            root.setBackgroundColor(Color.parseColor("#0b0b1a"));
            root.setClickable(true);   // swallow touches so the game underneath never receives them
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
                androidx.core.graphics.Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
            overlay = root;
            ((ViewGroup) activity.findViewById(android.R.id.content)).addView(root,
                new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            ViewCompat.requestApplyInsets(root);
            build(activity, root, list, 0, skipAfter);
        });
    }

    private int dp(Activity a, float v) { return Math.round(v * a.getResources().getDisplayMetrics().density); }

    // Builds the screen for ad number `index` of `list` and puts it in `root`, replacing the previous one
    private void build(final Activity a, final FrameLayout root, final List<NativeAd> list, final int index, final int skipAfter) {
        final NativeAd nativeAd = list.get(index);
        final NativeAdView adView = new NativeAdView(a);
        adView.setBackgroundColor(Color.parseColor("#0b0b1a"));

        LinearLayout col = new LinearLayout(a);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = dp(a, 20);
        col.setPadding(pad, dp(a, 60), pad, pad);   // top space is left free for the time bar and the corner buttons
        adView.addView(col, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // "Ad" label: required by policy, always visible
        TextView label = new TextView(a);
        label.setText(list.size() > 1 ? "Ad " + (index + 1) + " of " + list.size() : "Ad");
        label.setTextColor(Color.BLACK);
        label.setTextSize(12f);
        label.setTypeface(null, android.graphics.Typeface.BOLD);
        label.setPadding(dp(a, 8), dp(a, 2), dp(a, 8), dp(a, 2));
        GradientDrawable chip = new GradientDrawable();
        chip.setColor(Color.parseColor("#ffd60a"));
        chip.setCornerRadius(dp(a, 6));
        label.setBackground(chip);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.gravity = Gravity.START;
        col.addView(label, lp);

        // Media (image or video), takes the free space
        MediaView media = new MediaView(a);
        LinearLayout.LayoutParams mlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        mlp.topMargin = dp(a, 14);
        col.addView(media, mlp);

        // Icon + headline + advertiser
        LinearLayout row = new LinearLayout(a);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        rlp.topMargin = dp(a, 14);
        col.addView(row, rlp);

        ImageView icon = new ImageView(a);
        icon.setScaleType(ImageView.ScaleType.CENTER_CROP);
        if (nativeAd.getIcon() != null && nativeAd.getIcon().getDrawable() != null) icon.setImageDrawable(nativeAd.getIcon().getDrawable());
        else icon.setVisibility(View.GONE);
        row.addView(icon, new LinearLayout.LayoutParams(dp(a, 48), dp(a, 48)));
        adView.setIconView(icon);

        LinearLayout texts = new LinearLayout(a);
        texts.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        tlp.leftMargin = icon.getVisibility() == View.GONE ? 0 : dp(a, 12);
        row.addView(texts, tlp);

        TextView headline = new TextView(a);
        headline.setText(nativeAd.getHeadline());
        headline.setTextColor(Color.WHITE);
        headline.setTextSize(18f);
        headline.setTypeface(null, android.graphics.Typeface.BOLD);
        headline.setMaxLines(2);
        texts.addView(headline);
        adView.setHeadlineView(headline);

        if (nativeAd.getAdvertiser() != null) {
            TextView adv = new TextView(a);
            adv.setText(nativeAd.getAdvertiser());
            adv.setTextColor(Color.parseColor("#a1a1b5"));
            adv.setTextSize(13f);
            adv.setMaxLines(1);
            texts.addView(adv);
            adView.setAdvertiserView(adv);
        }

        if (nativeAd.getBody() != null) {
            TextView body = new TextView(a);
            body.setText(nativeAd.getBody());
            body.setTextColor(Color.parseColor("#d0d0e0"));
            body.setTextSize(14f);
            body.setMaxLines(3);
            LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            blp.topMargin = dp(a, 10);
            col.addView(body, blp);
            adView.setBodyView(body);
        }

        // Call to action
        if (nativeAd.getCallToAction() != null) {
            Button cta = new Button(a);
            cta.setText(nativeAd.getCallToAction());
            cta.setAllCaps(false);
            cta.setTextColor(Color.parseColor("#0b0b1a"));
            cta.setTextSize(16f);
            cta.setTypeface(null, android.graphics.Typeface.BOLD);
            GradientDrawable g = new GradientDrawable();
            g.setColor(Color.parseColor("#4cc9f0"));
            g.setCornerRadius(dp(a, 24));
            cta.setBackground(g);
            LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(a, 52));
            clp.topMargin = dp(a, 14);
            col.addView(cta, clp);
            adView.setCallToActionView(cta);
        }

        // AdChoices icon: required by policy, top left (the close button takes the top-right corner)
        AdChoicesView choices = new AdChoicesView(a);
        FrameLayout.LayoutParams clp2 = new FrameLayout.LayoutParams(dp(a, 24), dp(a, 24), Gravity.TOP | Gravity.START);
        clp2.topMargin = dp(a, 18);
        clp2.leftMargin = dp(a, 14);
        adView.addView(choices, clp2);
        adView.setAdChoicesView(choices);

        adView.registerNativeAd(nativeAd, media);

        // Time bar along the top edge, split into one segment per ad (like story progress bars).
        // Segments of ads already watched are full, the current one fills while the ad plays, the next ones are empty.
        // The ad cannot be closed until the current segment is full.
        LinearLayout bars = new LinearLayout(a);
        bars.setOrientation(LinearLayout.HORIZONTAL);
        FrameLayout.LayoutParams blp2 = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(a, 4), Gravity.TOP);
        blp2.topMargin = dp(a, 6);
        blp2.leftMargin = dp(a, 12);
        blp2.rightMargin = dp(a, 12);
        adView.addView(bars, blp2);
        View currentFill = null;
        for (int i = 0; i < list.size(); i++) {
            FrameLayout seg = new FrameLayout(a);
            View segTrack = new View(a);
            GradientDrawable t = new GradientDrawable();
            t.setColor(Color.parseColor("#33ffffff"));
            t.setCornerRadius(dp(a, 2));
            segTrack.setBackground(t);
            seg.addView(segTrack, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            View segFill = new View(a);
            GradientDrawable f = new GradientDrawable();
            f.setColor(Color.parseColor("#ffd60a"));
            f.setCornerRadius(dp(a, 2));
            segFill.setBackground(f);
            segFill.setPivotX(0f);                                   // grows from the left edge
            segFill.setScaleX(i < index || skipAfter <= 0 ? 1f : 0f); // watched (or no wait) = full
            seg.addView(segFill, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            if (i == index) currentFill = segFill;
            LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f);
            if (i > 0) slp.leftMargin = dp(a, 4);
            bars.addView(seg, slp);
        }
        final View fill = currentFill;

        // Close button: round outline with an X in the top-right corner. Hidden until the bar is full.
        // The touch area stays 44dp (easy to hit, required by policy); the drawn circle is smaller (30dp) and centered in it.
        // The X is drawn with lines from the exact center, not with a font glyph, so it can never sit off-center.
        final FrameLayout closeBtn = new FrameLayout(a);
        closeBtn.setContentDescription("Close");
        closeBtn.setClickable(true);
        closeBtn.setVisibility(View.GONE);
        final float stroke = dp(a, 1.5f);
        final Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        fillPaint.setColor(Color.parseColor("#99000000"));
        final Paint linePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        linePaint.setColor(Color.WHITE);
        linePaint.setStyle(Paint.Style.STROKE);
        linePaint.setStrokeWidth(stroke);
        linePaint.setStrokeCap(Paint.Cap.ROUND);
        View mark = new View(a) {
            @Override protected void onDraw(Canvas c) {
                float cx = getWidth() / 2f, cy = getHeight() / 2f;
                float r = Math.min(getWidth(), getHeight()) / 2f - stroke / 2f;
                c.drawCircle(cx, cy, r, fillPaint);
                c.drawCircle(cx, cy, r, linePaint);
                float h = r * 0.36f;     // half length of each stroke of the X
                c.drawLine(cx - h, cy - h, cx + h, cy + h, linePaint);
                c.drawLine(cx - h, cy + h, cx + h, cy - h, linePaint);
            }
        };
        closeBtn.addView(mark, new FrameLayout.LayoutParams(dp(a, 30), dp(a, 30), Gravity.CENTER));
        FrameLayout.LayoutParams xlp = new FrameLayout.LayoutParams(dp(a, 44), dp(a, 44), Gravity.TOP | Gravity.END);
        xlp.topMargin = dp(a, 14);
        xlp.rightMargin = dp(a, 14);
        adView.addView(closeBtn, xlp);

        // Swap in this ad's screen (the overlay itself stays, so there is no flash between two ads)
        root.removeAllViews();
        root.addView(adView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // X: free this ad, then either start the next one (with its own time bar) or close the whole screen
        closeBtn.setOnClickListener(v -> {
            stopProgress();
            nativeAd.destroy();          // frees the ad's media and registered views
            if (index + 1 < list.size()) build(a, root, list, index + 1, skipAfter);
            else close();
        });

        if (skipAfter > 0) {
            progress = ObjectAnimator.ofFloat(fill, View.SCALE_X, 0f, 1f);
            progress.setDuration(skipAfter * 1000L);
            progress.setInterpolator(new LinearInterpolator());
            progress.addListener(new AnimatorListenerAdapter() {
                @Override public void onAnimationEnd(Animator animation) {
                    closeBtn.setAlpha(0f);
                    closeBtn.setVisibility(View.VISIBLE);
                    closeBtn.animate().alpha(1f).setDuration(200).start();
                }
            });
            progress.start();
        } else {
            closeBtn.setVisibility(View.VISIBLE);
        }
    }

    private void stopProgress() {
        if (progress != null) {
            progress.removeAllListeners();   // cancel() would otherwise run the "finished" code and show X
            progress.cancel();
            progress = null;
        }
    }

    private void close() {
        stopProgress();
        if (overlay != null && overlay.getParent() != null) ((ViewGroup) overlay.getParent()).removeView(overlay);
        overlay = null;
        if (showCall != null) { showCall.resolve(); showCall = null; }
    }

    @Override
    protected void handleOnDestroy() {
        stopProgress();
        for (NativeAd n : ads.values()) n.destroy();
        ads.clear();
        super.handleOnDestroy();
    }
}
