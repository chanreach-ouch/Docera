import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const OUTPUT_DIR = path.resolve('screenshots_all_pages_and_scenes');
const BRAIN_DIR = 'C:/Users/Chanreach/.gemini/antigravity/brain/c9cb076e-b4d0-4dbd-8aad-1fe0e77fdeaf/screenshots_all_pages_and_scenes';

fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.mkdirSync(BRAIN_DIR, { recursive: true });

const scenes = [];

async function captureScene(page, filename, title, category, description, fullPage = false) {
  const localPath = path.join(OUTPUT_DIR, filename);
  const brainPath = path.join(BRAIN_DIR, filename);

  await page.waitForTimeout(600);
  await page.screenshot({ path: localPath, fullPage });
  await page.screenshot({ path: brainPath, fullPage });

  scenes.push({
    filename,
    title,
    category,
    description,
    localPath,
    brainPath,
  });
  console.log(`[Captured] ${filename} - ${title}`);
}

async function run() {
  console.log('Starting comprehensive screenshot capture for all pages and scenes...');

  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  });

  const context = await browser.newContext({
    deviceScaleFactor: 2,
    viewport: { width: 1440, height: 900 },
  });

  const page = await context.newPage();

  // 1. Dashboard Desktop (1440x900)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://localhost:8080/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '01_dashboard_desktop_1440.png', 'Dashboard (Desktop)', 'Dashboard', 'Primary workspace view with hero upload, popular tools, recent documents, and promo card.');

  // 2. Dashboard Widescreen (1920x1080)
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('http://localhost:8080/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '02_dashboard_widescreen_1920.png', 'Dashboard (Widescreen 1080p)', 'Dashboard', 'Full-width 1920x1080 layout showing expanded grid and sidebar proportions.');

  // 3. Dashboard Dark Theme (1440x900)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://localhost:8080/', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    localStorage.setItem('theme', 'dark');
  });
  await page.waitForTimeout(600);
  await captureScene(page, '03_dashboard_dark_theme_1440.png', 'Dashboard (Dark Theme)', 'Themes', 'Approved Region 5 dark theme with deep emerald background and vibrant green accents.');

  // Reset to Light mode
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    localStorage.setItem('theme', 'light');
  });
  await page.waitForTimeout(400);

  // 4. Dashboard Tablet (768x1024)
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('http://localhost:8080/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '04_dashboard_tablet_768.png', 'Dashboard (Tablet Portrait)', 'Responsive', 'Tablet layout with collapsed sidebar and stacked hero elements.');

  // 5. Dashboard Mobile (390x844 iPhone 14/15)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://localhost:8080/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '05_dashboard_mobile_390.png', 'Dashboard (Mobile Phone)', 'Responsive', 'Mobile view with single-column layout, touch-friendly cards, and 0 horizontal overflow.');

  // Reset to Desktop 1440
  await page.setViewportSize({ width: 1440, height: 900 });

  // 6. All Tools Directory Scrolled View (1440x900)
  await page.goto('http://localhost:8080/#tools', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const el = document.getElementById('tools');
    if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' });
  });
  await page.waitForTimeout(600);
  await captureScene(page, '06_all_tools_directory_1440.png', 'All Tools Directory (Desktop)', 'Tools Directory', 'All 26 PDF utilities categorized across 6 production workflow sections.');

  // 7. All Tools Directory (Full Page capture)
  await captureScene(page, '07_all_tools_directory_fullpage.png', 'All Tools Directory (Full Page)', 'Tools Directory', 'Complete full-page scroll capture showing every tool card and category.', true);

  // 8. Compress PDF Workflow (Region 2)
  await page.goto('http://localhost:8080/tools/compress', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '08_compress_pdf_workflow_1440.png', 'Compress PDF Workflow', 'Tools', 'Compress PDF page with High, Balanced (Recommended), and Low options, plus reduction estimates.');

  // 9. Compress PDF in Dark Theme
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.waitForTimeout(400);
  await captureScene(page, '09_compress_pdf_dark_1440.png', 'Compress PDF (Dark Theme)', 'Themes', 'Compress PDF workflow in dark emerald theme.');
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));

  // 10. Protect PDF Workflow (Region 3)
  await page.goto('http://localhost:8080/tools/security?tab=protect', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '10_protect_pdf_encrypt_1440.png', 'Protect PDF (Encrypt Password)', 'Tools', 'Protect PDF with password inputs, visibility toggles, and security shield card.');

  // 11. Unlock PDF Workflow
  await page.goto('http://localhost:8080/tools/security?tab=unlock', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '11_unlock_pdf_decrypt_1440.png', 'Unlock PDF (Decrypt Password)', 'Tools', 'Unlock PDF tab for removing password protection from encrypted documents.');

  // 12. Organize PDF Pages Workflow
  await page.goto('http://localhost:8080/tools/organize', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '12_organize_pdf_pages_1440.png', 'Organize PDF Pages', 'Tools', 'Organize PDF workspace for merging, splitting, reordering, and rotating pages.');

  // 13. Convert PDF Workflow
  await page.goto('http://localhost:8080/tools/convert', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '13_convert_pdf_workflow_1440.png', 'Convert PDF Workflow', 'Tools', 'Convert PDF to Word (DOCX), Excel (XLSX), PowerPoint (PPTX), and image formats.');

  // 14. OCR Scan to Text Workflow
  await page.goto('http://localhost:8080/tools/ocr', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '14_ocr_scan_to_text_1440.png', 'OCR Scan to Text', 'Tools', 'OCR text extraction tool with language selection for Khmer and English.');

  // 15. Forms & Sign Workflow
  await page.goto('http://localhost:8080/tools/forms-sign', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '15_forms_and_sign_workflow_1440.png', 'Forms & Sign Workflow', 'Tools', 'Fill form fields and apply legally-valid signatures on documents.');

  // 16. Customize PDF (Watermark, Page Numbers, Header/Footer)
  await page.goto('http://localhost:8080/tools/customize', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '16_customize_pdf_workflow_1440.png', 'Customize PDF Workspace', 'Tools', 'Watermark, page numbers, header and footer configuration.');

  // 17. Batch Processing Workflow
  await page.goto('http://localhost:8080/tools/batch', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '17_batch_processing_workflow_1440.png', 'Batch Processing Workspace', 'Tools', 'Bulk PDF processing across multiple documents simultaneously.');

  // 18. Settings & Local Storage
  await page.goto('http://localhost:8080/settings', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '18_settings_and_storage_1440.png', 'Settings & Storage', 'Settings', 'Workspace session settings, client-side privacy controls, and preferences.');

  // 19. 404 Route Not Found Scene
  await page.goto('http://localhost:8080/non-existent-page-demo', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '19_page_not_found_404.png', '404 Page Not Found Scene', 'System States', 'Friendly error boundary with navigation link back to workspace.');

  // 20. Upload Real Khmer Document to test Viewer and Editor
  console.log('Uploading sample document for Viewer & Editor scenes...');
  const khmerFixturePath = path.resolve('backend/tests/fixtures/khmer_document.pdf');
  let docHref = null;

  if (fs.existsSync(khmerFixturePath)) {
    const khmerPdfBuf = fs.readFileSync(khmerFixturePath);
    await page.goto('http://localhost:8080/', { waitUntil: 'networkidle' });
    const fileInput = await page.$('input[type="file"]');
    if (fileInput) {
      await fileInput.setInputFiles({
        name: 'របាយការណ៍_ហិរញ្ញវត្ថុ_២០២៤.pdf',
        mimeType: 'application/pdf',
        buffer: khmerPdfBuf,
      });

      const openLink = await page.waitForSelector('a[href*="/documents/"]', { timeout: 15000 });
      if (openLink) {
        docHref = await openLink.getAttribute('href');
      }
    }
  }

  if (docHref) {
    // 20. Document Viewer (Read-only)
    await page.goto(`http://localhost:8080${docHref}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(3000);
    await captureScene(page, '20_pdf_viewer_readonly_1440.png', 'PDF Viewer (Document Preview)', 'Viewer', 'Read-only document viewer with page navigation and zoom controls.');

    // 21. PDF Editor Desktop (Region 4)
    await page.goto(`http://localhost:8080${docHref}/edit`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(3500);
    await captureScene(page, '21_pdf_editor_main_1440.png', 'PDF Editor (Desktop 1440x900)', 'Editor', 'Approved Region 4 editor with header mode capsule, single tool row, thumbnails rail, floating zoom pill.');

    // 22. PDF Editor Widescreen (1920x1080)
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`http://localhost:8080${docHref}/edit`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(3500);
    await captureScene(page, '22_pdf_editor_widescreen_1920.png', 'PDF Editor (Widescreen 1920x1080)', 'Editor', 'Widescreen view of the PDF Editor with maximum canvas working space.');

    // Reset to 1440
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`http://localhost:8080${docHref}/edit`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(3000);

    // 23. PDF Editor with Active Text Selection & Properties Inspector
    try {
      const firstSpan = await page.$('.existing-text-span');
      if (firstSpan) {
        await firstSpan.click();
        await page.waitForTimeout(800);
        await captureScene(page, '23_pdf_editor_text_properties_active.png', 'PDF Editor (Text Properties Active)', 'Editor', 'Editor with existing Khmer text selected and properties panel active (Font, Size stepper, Color swatches, Alignment, Replacement textarea).');
      }
    } catch (e) {
      console.log('Note: Span click issue:', e.message);
    }

    // 24. PDF Editor in Dark Theme
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.waitForTimeout(800);
    await captureScene(page, '24_pdf_editor_dark_theme_1440.png', 'PDF Editor (Dark Theme)', 'Themes', 'PDF Editor interface rendered in dark theme with preserved document colors.');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));

    // 25. Interactive Signature Pad Modal
    try {
      // Click on Fill & Sign mode or open signature modal
      const sigBtn = await page.$('button[title*="Signature"], button[aria-label*="Signature"], .editor-mode-pill:has-text("Fill & Sign")');
      if (sigBtn) {
        await sigBtn.click();
        await page.waitForTimeout(1000);
      }
      // Or trigger signature modal directly in forms-sign
      await page.goto('http://localhost:8080/tools/forms-sign', { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);
      const drawBtn = await page.$('button:has-text("Draw signature"), button:has-text("Add Signature"), button:has-text("Sign")');
      if (drawBtn) {
        await drawBtn.click();
        await page.waitForTimeout(800);
        await captureScene(page, '25_signature_pad_modal_active.png', 'Signature Pad Modal', 'Interactive Modals', 'Interactive modal for drawing, typing, or uploading handwritten signatures.');
      }
    } catch (e) {
      console.log('Note: Signature modal:', e.message);
    }
  }

  // Generate Catalog INDEX.md
  let indexMd = `# Docera — Comprehensive Visual Catalog of All Pages & Scenes\n\n`;
  indexMd += `Captured on: ${new Date().toISOString()}\n`;
  indexMd += `Total Scenes Captured: **${scenes.length}**\n\n`;
  indexMd += `| # | Thumbnail | Scene Name | Category | Description |\n`;
  indexMd += `| :--- | :--- | :--- | :--- | :--- |\n`;

  scenes.forEach((s, idx) => {
    indexMd += `| ${idx + 1} | [${s.filename}](file:///${s.localPath.replace(/\\\\/g, '/')}) | **${s.title}** | \`${s.category}\` | ${s.description} |\n`;
  });

  fs.writeFileSync(path.join(OUTPUT_DIR, 'INDEX.md'), indexMd, 'utf-8');
  fs.writeFileSync(path.join(BRAIN_DIR, 'INDEX.md'), indexMd, 'utf-8');

  await browser.close();
  console.log(`\nAll ${scenes.length} pages and scenes captured successfully! Saved to:`);
  console.log(`1. Workspace: ${OUTPUT_DIR}`);
  console.log(`2. Artifacts: ${BRAIN_DIR}`);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
