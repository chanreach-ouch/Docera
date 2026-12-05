import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const OUTPUT_DIR = path.resolve('docs/screenshots_refined');
const BRAIN_DIR = 'C:/Users/Chanreach/.gemini/antigravity/brain/c9cb076e-b4d0-4dbd-8aad-1fe0e77fdeaf/screenshots_refined';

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
  console.log('Starting refined screenshot capture for Docera...');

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

  // 6. All Tools Directory
  await page.goto('http://localhost:8080/#tools', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const el = document.getElementById('tools');
    if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' });
  });
  await page.waitForTimeout(600);
  await captureScene(page, '06_all_tools_directory_1440.png', 'All Tools Directory (Desktop)', 'Tools Directory', 'All 26 PDF utilities categorized across 6 production workflow sections.');

  // 7. Templates Library
  await page.goto('http://localhost:8080/templates', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '07_templates_library_1440.png', 'Document Templates Library', 'Templates', 'Curated starter document templates with category filters and instant open-in-editor.');

  // 8. Compress PDF
  await page.goto('http://localhost:8080/tools/compress', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '08_compress_pdf_workflow_1440.png', 'Compress PDF Workflow', 'Workflows', 'Region 2 approved Compress PDF route with 3-tier presets and estimated reduction metrics.');

  // 9. Compress PDF Dark Theme
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    localStorage.setItem('theme', 'dark');
  });
  await page.waitForTimeout(600);
  await captureScene(page, '09_compress_pdf_dark_1440.png', 'Compress PDF (Dark Theme)', 'Themes', 'Compress PDF route rendered in dark theme with emerald active cards.');
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    localStorage.setItem('theme', 'light');
  });
  await page.waitForTimeout(400);

  // 10. Protect PDF Encrypt
  await page.goto('http://localhost:8080/tools/security', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '10_protect_pdf_encrypt_1440.png', 'Protect PDF (Encrypt Mode)', 'Workflows', 'Region 3 approved Protect PDF route with dual password inputs and security notice.');

  // 11. Unlock PDF Decrypt
  await page.goto('http://localhost:8080/tools/security?tab=unlock', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '11_unlock_pdf_decrypt_1440.png', 'Unlock PDF (Decrypt Mode)', 'Workflows', 'Unlock PDF route with password entry and permission verification.');

  // 12. Organize & Merge PDF
  await page.goto('http://localhost:8080/tools/organize', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '12_organize_pdf_pages_1440.png', 'Organize & Merge PDF', 'Workflows', 'Multi-file merge, split ranges, and visual page organizer.');

  // 13. Convert PDF
  await page.goto('http://localhost:8080/tools/convert', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '13_convert_pdf_workflow_1440.png', 'Convert PDF Workflow', 'Workflows', 'Refined conversion route with segmented tabs for Images, Office, Text, and HTML.');

  // 14. OCR Scan to Text
  await page.goto('http://localhost:8080/tools/ocr', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '14_ocr_scan_to_text_1440.png', 'OCR & Scan Detection', 'Workflows', 'Tesseract OCR integration with language detection, scan check, and searchable PDF generator.');

  // 15. Forms & Sign (Visual Signature Tab)
  await page.goto('http://localhost:8080/tools/forms-sign?tab=visual-sign', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '15_forms_and_sign_workflow_1440.png', 'Forms & Sign (Visual Placement)', 'Workflows', 'Visual signature placement with interactive mini-page preview and quick preset chips.');

  // 16. Forms & Sign (AcroForms Tab)
  await page.goto('http://localhost:8080/tools/forms-sign?tab=forms', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '16_forms_sign_acroforms_1440.png', 'Forms & Sign (AcroForms)', 'Workflows', 'Interactive PDF AcroForm field inspector and field injection tool.');

  // 17. Forms & Sign (Digital Sign Tab)
  await page.goto('http://localhost:8080/tools/forms-sign?tab=digital-sign', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await captureScene(page, '17_forms_sign_digital_1440.png', 'Forms & Sign (PKCS#7 Digital)', 'Workflows', 'Cryptographic PKCS#7 digital signature creation and signature verification.');

  // 18. Customize PDF
  await page.goto('http://localhost:8080/tools/customize', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '18_customize_pdf_workflow_1440.png', 'Customize PDF Workflow', 'Workflows', 'Organized tabs for watermarks, headers, footers, page numbering, and background tints.');

  // 19. Batch Processing
  await page.goto('http://localhost:8080/tools/batch', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '19_batch_processing_workflow_1440.png', 'Batch Processing Workflow', 'Workflows', 'Multi-document batch queue with per-file status badges and unified ZIP export.');

  // 20. Settings & Storage
  await page.goto('http://localhost:8080/settings', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '20_settings_and_storage_1440.png', 'Settings & Storage', 'Settings', 'Workspace parameters, session storage limits, and privacy guarantees.');

  // 21. Page Not Found (404)
  await page.goto('http://localhost:8080/some-nonexistent-route-for-testing', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await captureScene(page, '21_page_not_found_404_1440.png', 'Page Not Found (404)', 'System States', 'Branded 404 view with Docera identity, helpful messaging, and return links.');

  // 22. Upload Sample Khmer Document for Viewer & Editor Scenes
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
    // 22. Document Viewer (Read-only)
    await page.goto(`http://localhost:8080${docHref}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await captureScene(page, '22_pdf_viewer_readonly_1440.png', 'PDF Viewer (Document Preview)', 'Viewer', 'Read-only document viewer with page navigation and zoom controls.');

    // 23. PDF Editor Desktop (Region 4)
    await page.goto(`http://localhost:8080${docHref}/edit`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(3000);
    await captureScene(page, '23_pdf_editor_main_1440.png', 'PDF Editor (Desktop 1440x900)', 'Editor', 'Approved Region 4 editor with header mode capsule, single tool row, thumbnails rail, floating zoom pill.');

    // 24. PDF Editor Widescreen (1920x1080)
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`http://localhost:8080${docHref}/edit`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await captureScene(page, '24_pdf_editor_widescreen_1920.png', 'PDF Editor (Widescreen 1920x1080)', 'Editor', 'Widescreen view of the PDF Editor with maximum canvas working space.');

    // Reset to 1440
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`http://localhost:8080${docHref}/edit`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);

    // 25. PDF Editor with Active Text Selection & Properties Inspector
    try {
      const firstSpan = await page.$('.existing-text-span');
      if (firstSpan) {
        await firstSpan.click();
        await page.waitForTimeout(800);
        await captureScene(page, '25_pdf_editor_text_properties_active.png', 'PDF Editor (Text Properties Active)', 'Editor', 'Editor with existing Khmer text selected and properties panel active (Font, Size stepper, Color swatches, Alignment, Replacement textarea).');
      }
    } catch (e) {
      console.log('Note: Span click issue:', e.message);
    }

    // 26. PDF Editor in Dark Theme
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.waitForTimeout(800);
    await captureScene(page, '26_pdf_editor_dark_theme_1440.png', 'PDF Editor (Dark Theme)', 'Themes', 'PDF Editor interface rendered in dark theme with preserved document colors.');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));

    // 27. Interactive Signature Pad Modal
    try {
      await page.goto('http://localhost:8080/tools/forms-sign', { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);
      const drawBtn = await page.$('button:has-text("Create signature"), button:has-text("Draw signature"), button:has-text("Add Signature")');
      if (drawBtn) {
        await drawBtn.click();
        await page.waitForTimeout(800);
        await captureScene(page, '27_signature_pad_modal_active.png', 'Signature Pad Modal', 'Modals', 'Interactive modal for drawing, typing, or uploading handwritten signatures.');
      }
    } catch (e) {
      console.log('Note: Signature modal:', e.message);
    }
  }

  // Generate INDEX.md in both directories
  const generateIndexMarkdown = (targetDir) => {
    let md = `# Docera Refined UI & Scene Catalog\n\n`;
    md += `*Captured automatically at ${new Date().toISOString()}*\n\n`;
    md += `Total Scenes Captured: **${scenes.length}**\n\n`;
    md += `## Table of Scenes\n\n`;
    md += `| # | Scene | Category | Resolution | File |\n`;
    md += `|---|-------|----------|------------|------|\n`;

    scenes.forEach((s, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      md += `| ${num} | **${s.title}** | \`${s.category}\` | 2x DPR | [\`${s.filename}\`](./${s.filename}) |\n`;
    });

    md += `\n## Visual Gallery\n\n`;

    let currentCat = '';
    scenes.forEach((s, idx) => {
      if (s.category !== currentCat) {
        currentCat = s.category;
        md += `\n### ${currentCat}\n\n`;
      }
      md += `#### ${idx + 1}. ${s.title}\n`;
      md += `*${s.description}*\n\n`;
      md += `![${s.title}](./${s.filename})\n\n`;
      md += `---\n\n`;
    });

    fs.writeFileSync(path.join(targetDir, 'INDEX.md'), md, 'utf8');
  };

  generateIndexMarkdown(OUTPUT_DIR);
  generateIndexMarkdown(BRAIN_DIR);

  console.log(`\nAll ${scenes.length} refined scenes captured successfully!`);
  await browser.close();
}

run().catch(err => {
  console.error('Screenshot capture failed:', err);
  process.exit(1);
});
