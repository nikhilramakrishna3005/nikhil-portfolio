import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { hrefOn, isPage } from "./href.ts";

describe("hrefOn", () => {
  test("shortens a place on the same page to the place alone", () => {
    assert.equal(hrefOn("/", "/#skills"), "#skills");
    assert.equal(hrefOn("/projects", "/projects#tapact"), "#tapact");
  });

  test("keeps a place on another page in full", () => {
    assert.equal(hrefOn("/projects", "/#skills"), "/#skills");
    assert.equal(hrefOn("/", "/projects#tapact"), "/projects#tapact");
  });

  test("turns the page itself into its top", () => {
    assert.equal(hrefOn("/", "/"), "#top");
    assert.equal(hrefOn("/projects", "/projects"), "#top");
  });

  test("keeps another page as it is", () => {
    assert.equal(hrefOn("/", "/projects"), "/projects");
    assert.equal(hrefOn("/projects", "/"), "/");
  });

  test("leaves alone what does not lead into the site", () => {
    assert.equal(hrefOn("/", "#top"), "#top");
    assert.equal(hrefOn("/", "https://github.com/someone"), "https://github.com/someone");
    assert.equal(hrefOn("/", "mailto:someone@example.com"), "mailto:someone@example.com");
    assert.equal(hrefOn("/", "//example.com/"), "//example.com/");
  });
});

describe("isPage", () => {
  test("is true for a page of the site, with or without a place on it", () => {
    assert.equal(isPage("/"), true);
    assert.equal(isPage("/projects"), true);
    assert.equal(isPage("/projects#tapact"), true);
    assert.equal(isPage("/#skills"), true);
  });

  test("is false for a place on this page, a file and another site", () => {
    assert.equal(isPage("#skills"), false);
    assert.equal(isPage("/resume.pdf"), false);
    assert.equal(isPage("https://github.com/someone"), false);
    assert.equal(isPage("mailto:someone@example.com"), false);
    assert.equal(isPage("//example.com/"), false);
  });
});
