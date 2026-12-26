import { test, chromium, Browser, Page, BrowserContext } from "@playwright/test";

let browser: Browser;
let context: BrowserContext;
let page: Page

test.describe('testing product details ', () => {
    test.beforeAll(async () => {
        browser = await chromium.launch({ channel: "chrome", slowMo: 500 });
        context = await browser.newContext();
        page = await context.newPage();
        await page.goto('/');
    })

    test.afterAll(async () => {
        await context?.close();
        await page?.close();
    })

})
