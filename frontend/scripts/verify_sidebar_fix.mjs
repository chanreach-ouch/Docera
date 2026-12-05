import { chromium } from '@playwright/test';
import path from 'path';

async function verify() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark', // Test specifically with OS dark mode active
  });
  const page = await context.newPage();

  // Explicitly initialize with Light theme in localStorage
  await page.addInitScript(() => {
    localStorage.setItem('docera-theme', 'light');
    localStorage.setItem('theme', 'light');
  });

  console.log('1. Loading Workspace Dashboard in Light Mode (with OS dark mode active)...');
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);

  const initialSidebar = await page.evaluate(() => {
    const el = document.querySelector('.sidebar');
    const cs = window.getComputedStyle(el);
    return {
      bg: cs.backgroundColor,
      width: cs.width,
      position: cs.position,
      borderRadius: cs.borderRadius,
      color: cs.color,
      dataTheme: document.documentElement.getAttribute('data-theme'),
    };
  });
  console.log('Initial dashboard sidebar style:', initialSidebar);

  console.log('2. Navigating to PDF Editor...');
  await page.goto('http://127.0.0.1:5173/documents/test-doc/edit', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);

  console.log('3. Navigating BACK to Workspace Dashboard...');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);

  const backSidebar = await page.evaluate(() => {
    const el = document.querySelector('.sidebar');
    const cs = window.getComputedStyle(el);
    return {
      bg: cs.backgroundColor,
      width: cs.width,
      position: cs.position,
      borderRadius: cs.borderRadius,
      color: cs.color,
      dataTheme: document.documentElement.getAttribute('data-theme'),
    };
  });
  console.log('After navigating back to dashboard, sidebar style:', backSidebar);

  const screenshotPath = path.resolve('docs/screenshots_refined/verified_sidebar_after_back.png');
  await page.screenshot({ path: screenshotPath });
  console.log(`Saved verification screenshot to ${screenshotPath}`);

  // Assertions
  const isLight = backSidebar.bg === 'rgb(250, 250, 250)' || backSidebar.bg === '#fafafa';
  console.log(`Sidebar background is approved light (#FAFAFA): ${isLight ? 'PASS' : 'FAIL (' + backSidebar.bg + ')'}`);
  console.log(`Sidebar width is 250px: ${backSidebar.width === '250px' ? 'PASS' : 'FAIL (' + backSidebar.width + ')'}`);
  console.log(`Sidebar position is sticky: ${backSidebar.position === 'sticky' ? 'PASS' : 'FAIL (' + backSidebar.position + ')'}`);

  // Test 4: Toggle to Dark theme, then toggle back
  console.log('4. Testing theme toggle button...');
  const themeToggle = await page.$('.theme-toggle-btn');
  if (themeToggle) {
    await themeToggle.click();
    await page.waitForTimeout(400);
    const darkSidebarBg = await page.evaluate(() => window.getComputedStyle(document.querySelector('.sidebar')).backgroundColor);
    console.log('Toggled to dark theme - sidebar bg:', darkSidebarBg);

    await themeToggle.click();
    await page.waitForTimeout(400);
    const lightSidebarBg = await page.evaluate(() => window.getComputedStyle(document.querySelector('.sidebar')).backgroundColor);
    console.log('Toggled back to light theme - sidebar bg:', lightSidebarBg);
  }

  await browser.close();

  if (!isLight || backSidebar.width !== '250px' || backSidebar.position !== 'sticky') {
    process.exit(1);
  }
}

verify().catch(err => {
  console.error('Verification failed:', err);
  process.exit(1);
});
