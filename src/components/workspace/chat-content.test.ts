import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnswerContent, splitGeneralKnowledge } from "./chat-content";
import { PlayerProvider } from "./player-context";

const render = (content: string) => renderToStaticMarkup(createElement(PlayerProvider, null, createElement(AnswerContent, { content })));

describe("chat answer rendering", () => {
  it("separates the general-knowledge section", () => {
    expect(splitGeneralKnowledge("در ویدیو [1:00]\n\n### دانش عمومی\nبیرون از ویدیو")).toEqual({ video: "در ویدیو [1:00]", general: "بیرون از ویدیو" });
    expect(splitGeneralKnowledge("فقط ویدیو")).toEqual({ video: "فقط ویدیو", general: null });
  });

  it("renders timestamps as seek buttons, lists and bold, and never raw HTML", () => {
    const html = render("**مهم:** نکته [1:05]\n- اول\n- دوم\n<script>alert(1)</script>\n\n### دانش عمومی\nتوضیح");
    expect(html).toContain("<strong>مهم:</strong>");
    expect(html).toMatch(/<button[^>]*aria-label="پخش از 1:05"/);
    expect(html).toContain("<li");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("دانش عمومی — خارج از محتوای ویدیو");
  });
});
