import React, { createContext, useContext, useEffect, useState } from 'react';

export type Locale = 'en' | 'km';

const DICTIONARY = {
  en: {
    // Navigation & Shell
    'nav.workspace': 'All Tools',
    'nav.editor': 'PDF Editor',
    'nav.recent': 'Recent Files',
    'nav.templates': 'Templates',
    'nav.settings': 'Settings',
    'nav.openFile': 'Open File',
    'nav.searchTools': 'Search tools…',
    'nav.language': 'Language',
    'nav.themeLight': 'Light',
    'nav.themeDark': 'Dark',
    'nav.sessionStorage': 'Session Storage',
    'nav.files': 'files',
    'nav.file': 'file',
    'nav.of': 'of',

    // Homepage / Tool Directory
    'home.title': 'PDF tools & desktop editor',
    'home.subtitle': 'Edit text directly, organize pages, convert formats, OCR Khmer & English scans, sign, and redact securely.',
    'home.dropTitle': 'Drop PDFs here to open or process',
    'home.chooseFiles': 'Select PDF Files',
    'home.uploading': 'Uploading…',
    'home.supports': 'Supports PDF up to',
    'home.allTools': 'All Tools',
    'home.recentTitle': 'Recent documents',
    'home.recentDesc': 'Files active in your current local session.',
    'home.recentEmptyTitle': 'Your workspace is ready.',
    'home.recentEmptyDesc': 'Open your first PDF above to read, edit, or pass between tools.',
    'home.refresh': 'Refresh',
    'home.openEditor': 'Edit',
    'home.openViewer': 'View',
    'home.download': 'Download',
    'home.rename': 'Rename',
    'home.delete': 'Delete',
    'home.footerPrivacy': 'Original files stay preserved. Local browser tools execute directly on your device.',
    'home.footerRetention': 'Session retention',

    // Categories
    'cat.all': 'All Tools',
    'cat.organize': 'Organize',
    'cat.edit': 'Edit',
    'cat.convert': 'Convert',
    'cat.optimize': 'Optimize',
    'cat.security': 'Security',
    'cat.sign': 'Sign & Forms',
    'cat.ocr': 'OCR',
    'cat.batch': 'Batch',

    // Standalone Tool Workflow
    'tool.backHome': 'Docera',
    'tool.selectPdf': 'Select PDF',
    'tool.dropHint': 'or drag and drop a PDF file here',
    'tool.pickWorkspace': 'Or pick from workspace:',
    'tool.process': 'Process',
    'tool.processing': 'Processing…',
    'tool.complete': 'Complete',
    'tool.downloadResult': 'Download Result',
    'tool.continueWith': 'Continue without re-uploading',
    'tool.savingToSession': 'Saving to workspace…',
    'tool.openInEditor': 'Open in PDF Editor',
    'tool.sendToCompress': 'Compress',
    'tool.sendToOrganize': 'Organize',
    'tool.sendToSecurity': 'Protect / Redact',
    'tool.sendToSign': 'Sign & Forms',
    'tool.sendToOcr': 'OCR',

    // Editor & Viewer
    'editor.home': 'Home',
    'editor.saveCopy': 'Save copy',
    'editor.exportPdf': 'Export PDF',
    'editor.print': 'Print',
    'editor.undo': 'Undo',
    'editor.redo': 'Redo',
    'editor.select': 'Select',
    'editor.hand': 'Hand',
    'editor.editText': 'Edit Text',
    'editor.addText': 'Add Text',
    'editor.addImage': 'Add Image',
    'editor.annotate': 'Annotate',
    'editor.shapes': 'Shapes',
    'editor.sign': 'Sign',
    'editor.organize': 'Organize',
    'editor.convert': 'Convert',
    'editor.protect': 'Protect',
    'editor.ocr': 'OCR',
    'editor.toolsTab': 'Tools',
    'editor.pagesTab': 'Pages',
    'editor.outlineTab': 'Outline',
    'editor.searchTab': 'Search',
    'editor.commentsTab': 'Comments',
    'editor.properties': 'Properties',
    'editor.noSelection': 'No element selected',
    'editor.noSelectionHint': 'Click any text, image, or annotation on the page to edit its properties.',
    'editor.page': 'Page',
    'editor.fitWidth': 'Fit Width',
    'editor.fitPage': 'Fit Page',
    'editor.actualSize': 'Actual Size (100%)',
    'editor.continuous': 'Continuous',
    'editor.singlePage': 'Single Page',
    'editor.twoPage': 'Two Pages',
    'editor.noOutline': 'This document has no embedded bookmarks or outline.',
    'editor.noComments': 'No comments or annotations placed yet.',
    'editor.searchPlaceholder': 'Find in document…',
  },
  km: {
    // Navigation & Shell
    'nav.workspace': 'ឧបករណ៍ទាំងអស់',
    'nav.editor': 'កម្មវិធីកែ PDF',
    'nav.recent': 'ឯកសារថ្មីៗ',
    'nav.templates': 'គំរូឯកសារ',
    'nav.settings': 'ការកំណត់',
    'nav.openFile': 'បើកឯកសារ',
    'nav.searchTools': 'ស្វែងរកឧបករណ៍…',
    'nav.language': 'ភាសា',
    'nav.themeLight': 'ភ្លឺ',
    'nav.themeDark': 'ងងឹត',
    'nav.sessionStorage': 'ទំហំផ្ទុកបណ្ដោះអាសន្ន',
    'nav.files': 'ឯកសារ',
    'nav.file': 'ឯកសារ',
    'nav.of': 'នៃ',

    // Homepage / Tool Directory
    'home.title': 'ឧបករណ៍ PDF និងកម្មវិធីកែសម្រួលឯកសារ',
    'home.subtitle': 'កែសម្រួលអត្ថបទផ្ទាល់ រៀបចំទំព័រ បម្លែងឯកសារ ស្កេន OCR ភាសាខ្មែរ និងអង់គ្លេស ចុះហត្ថលេខា និងលុបទិន្នន័យសម្ងាត់ដោយសុវត្ថិភាព។',
    'home.dropTitle': 'ទាញយកឯកសារ PDF មកដាក់ទីនេះដើម្បីបើក ឬដំណើរការ',
    'home.chooseFiles': 'ជ្រើសរើសឯកសារ PDF',
    'home.uploading': 'កំពុងផ្ទុកឡើង…',
    'home.supports': 'គាំទ្រ PDF រហូតដល់',
    'home.allTools': 'ឧបករណ៍ទាំងអស់',
    'home.recentTitle': 'ឯកសារថ្មីៗ',
    'home.recentDesc': 'ឯកសារដែលកំពុងប្រើប្រាស់ក្នុងសម័យនេះ។',
    'home.recentEmptyTitle': 'មិនទាន់មានឯកសារនៅឡើយទេ។',
    'home.recentEmptyDesc': 'សូមបើកឯកសារ PDF ខាងលើដើម្បីអាន កែសម្រួល ឬប្រើឧបករណ៍ផ្សេងៗ។',
    'home.refresh': 'ផ្ទុកឡើងវិញ',
    'home.openEditor': 'កែសម្រួល',
    'home.openViewer': 'មើល',
    'home.download': 'ទាញយក',
    'home.rename': 'ប្ដូរឈ្មោះ',
    'home.delete': 'លុប',
    'home.footerPrivacy': 'ឯកសារដើមត្រូវបានរក្សាទុកដដែល។ ឧបករណ៍ក្នុងកម្មវិធីរុករកដំណើរការផ្ទាល់លើឧបករណ៍របស់អ្នក។',
    'home.footerRetention': 'រយៈពេលរក្សាទុក',

    // Categories
    'cat.all': 'ទាំងអស់',
    'cat.organize': 'រៀបចំទំព័រ',
    'cat.edit': 'កែសម្រួល',
    'cat.convert': 'បម្លែងឯកសារ',
    'cat.optimize': 'បង្ហាប់ និងកែលម្អ',
    'cat.security': 'សុវត្ថិភាព',
    'cat.sign': 'ចុះហត្ថលេខា និងទម្រង់',
    'cat.ocr': 'ស្កេនអក្សរ OCR',
    'cat.batch': 'ដំណើរការច្រើនឯកសារ',

    // Standalone Tool Workflow
    'tool.backHome': 'Docera',
    'tool.selectPdf': 'ជ្រើសរើស PDF',
    'tool.dropHint': 'ឬទាញឯកសារ PDF មកដាក់ទីនេះ',
    'tool.pickWorkspace': 'ឬជ្រើសពីឯកសារក្នុងសម័យ៖',
    'tool.process': 'ដំណើរការ',
    'tool.processing': 'កំពុងដំណើរការ…',
    'tool.complete': 'បានបញ្ចប់',
    'tool.downloadResult': 'ទាញយកលទ្ធផល',
    'tool.continueWith': 'បន្តប្រើឧបករណ៍ផ្សេងដោយមិនបាច់ផ្ទុកឡើងម្ដងទៀត',
    'tool.savingToSession': 'កំពុងរក្សាទុកទៅឯកសារ…',
    'tool.openInEditor': 'បើកក្នុងកម្មវិធីកែ PDF',
    'tool.sendToCompress': 'បង្ហាប់',
    'tool.sendToOrganize': 'រៀបចំទំព័រ',
    'tool.sendToSecurity': 'ការពារ / លុបសម្ងាត់',
    'tool.sendToSign': 'ចុះហត្ថលេខា',
    'tool.sendToOcr': 'ស្កេន OCR',

    // Editor & Viewer
    'editor.home': 'ទំព័រដើម',
    'editor.saveCopy': 'រក្សាទុកច្បាប់ចម្លង',
    'editor.exportPdf': 'នាំចេញ PDF',
    'editor.print': 'បោះពុម្ព',
    'editor.undo': 'មិនធ្វើវិញ',
    'editor.redo': 'ធ្វើវិញ',
    'editor.select': 'ជ្រើសរើស',
    'editor.hand': 'រំកិលទំព័រ',
    'editor.editText': 'កែអត្ថបទ',
    'editor.addText': 'បន្ថែមអត្ថបទ',
    'editor.addImage': 'បន្ថែមរូបភាព',
    'editor.annotate': 'ចំណាំ',
    'editor.shapes': 'រូបរាង',
    'editor.sign': 'ហត្ថលេខា',
    'editor.organize': 'រៀបចំទំព័រ',
    'editor.convert': 'បម្លែង',
    'editor.protect': 'ការពារ',
    'editor.ocr': 'OCR',
    'editor.toolsTab': 'ឧបករណ៍',
    'editor.pagesTab': 'ទំព័រ',
    'editor.outlineTab': 'មាតិកា',
    'editor.searchTab': 'ស្វែងរក',
    'editor.commentsTab': 'មតិយោបល់',
    'editor.properties': 'លក្ខណៈសម្បត្តិ',
    'editor.noSelection': 'មិនទាន់បានជ្រើសរើសធាតុណាមួយទេ',
    'editor.noSelectionHint': 'ចុចលើអត្ថបទ រូបភាព ឬចំណាំនៅលើទំព័រដើម្បីកែសម្រួលលក្ខណៈសម្បត្តិ។',
    'editor.page': 'ទំព័រ',
    'editor.fitWidth': 'សមទទឹង',
    'editor.fitPage': 'សមទំព័រ',
    'editor.actualSize': 'ទំហំពិត (100%)',
    'editor.continuous': 'រំកិលបន្ត',
    'editor.singlePage': 'មួយទំព័រ',
    'editor.twoPage': 'ពីរទំព័រទន្ទឹមគ្នា',
    'editor.noOutline': 'ឯកសារនេះមិនមានមាតិកា ឬចំណាំទំព័រទេ។',
    'editor.noComments': 'មិនទាន់មានមតិយោបល់ ឬចំណាំនៅឡើយទេ។',
    'editor.searchPlaceholder': 'ស្វែងរកក្នុងឯកសារ…',
  },
} as const;

export type TranslationKey = keyof typeof DICTIONARY.en;

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => undefined,
  t: key => DICTIONARY.en[key],
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (typeof window === 'undefined') return 'en';
    try {
      const saved = localStorage.getItem('docera-lang');
      if (saved === 'km' || saved === 'en') return saved;
    } catch {
      // ignore storage errors
    }
    return 'en';
  });

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      localStorage.setItem('docera-lang', locale);
    } catch {
      // ignore
    }
  }, [locale]);

  const setLocale = (next: Locale) => setLocaleState(next);
  const t = (key: TranslationKey): string => DICTIONARY[locale][key] ?? DICTIONARY.en[key];

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
