export interface ToolItem {
  id: string;
  label: string;
  labelKm: string;
  description: string;
  descriptionKm: string;
  to: string;
  execution: 'Local' | 'Server' | 'Local / Server';
  icon: string;
}

export interface ToolGroup {
  id: string;
  name: string;
  nameKm: string;
  description: string;
  descriptionKm: string;
  tools: readonly ToolItem[];
}

export const toolGroups: readonly ToolGroup[] = [
  {
    id: 'organize',
    name: 'Organize',
    nameKm: 'រៀបចំទំព័រ',
    description: 'Combine, split, reorder, rotate, extract, duplicate, or delete pages locally.',
    descriptionKm: 'បញ្ចូលគ្នា បំបែក តម្រៀប បង្វិល ទាញយក ស្ទួន ឬលុបទំព័រនៅលើឧបករណ៍ផ្ទាល់។',
    tools: [
      {
        id: 'merge',
        label: 'Merge PDF',
        labelKm: 'បញ្ចូល PDF',
        description: 'Combine multiple PDF files into one clean document.',
        descriptionKm: 'បញ្ចូលឯកសារ PDF ច្រើនទៅជាឯកសារតែមួយ។',
        to: '/tools/organize?mode=merge',
        execution: 'Local',
        icon: 'Combine',
      },
      {
        id: 'split',
        label: 'Split PDF',
        labelKm: 'បំបែក PDF',
        description: 'Separate pages by custom ranges, every N pages, or extracts.',
        descriptionKm: 'បំបែកទំព័រតាមចន្លោះលេខទំព័រ ឬរៀងរាល់ N ទំព័រ។',
        to: '/tools/organize?mode=split',
        execution: 'Local',
        icon: 'Split',
      },
      {
        id: 'reorder',
        label: 'Organize & Reorder',
        labelKm: 'រៀបចំ និងតម្រៀបទំព័រ',
        description: 'Drag and drop page thumbnails, insert blank pages, or duplicate.',
        descriptionKm: 'អូសតម្រៀបទំព័រ បន្ថែមទំព័រទទេ ឬចម្លងទំព័រ។',
        to: '/tools/organize?mode=pages',
        execution: 'Local',
        icon: 'ArrowUpDown',
      },
      {
        id: 'rotate',
        label: 'Rotate pages',
        labelKm: 'បង្វិលទំព័រ',
        description: 'Rotate individual pages or all pages 90° clockwise or counter-clockwise.',
        descriptionKm: 'បង្វិលទំព័រនីមួយៗ ឬទាំងអស់ 90° តាមទិសដៅចង់បាន។',
        to: '/tools/organize?mode=pages',
        execution: 'Local',
        icon: 'RotateCw',
      },
      {
        id: 'extract',
        label: 'Extract pages',
        labelKm: 'ទាញយកទំព័រ',
        description: 'Save selected page subsets as a standalone PDF or ZIP.',
        descriptionKm: 'រក្សាទុកទំព័រដែលបានជ្រើសជាឯកសារ PDF ដាច់ដោយឡែក។',
        to: '/tools/organize?mode=split',
        execution: 'Local',
        icon: 'FileOutput',
      },
      {
        id: 'delete-pages',
        label: 'Delete pages',
        labelKm: 'លុបទំព័រ',
        description: 'Remove unwanted pages permanently from the document.',
        descriptionKm: 'លុបទំព័រដែលមិនត្រូវការចេញពីឯកសារ។',
        to: '/tools/organize?mode=pages',
        execution: 'Local',
        icon: 'Trash2',
      },
    ],
  },
  {
    id: 'edit',
    name: 'Edit',
    nameKm: 'កែសម្រួល',
    description: 'Read, modify text & images, annotate, add watermarks, and format pages.',
    descriptionKm: 'អាន កែអត្ថបទ និងរូបភាព បន្ថែមចំណាំ និងដាក់សញ្ញាទឹក។',
    tools: [
      {
        id: 'edit-pdf',
        label: 'Edit PDF',
        labelKm: 'កែសម្រួល PDF',
        description: 'Modify existing text directly, add text boxes, images, and shapes.',
        descriptionKm: 'កែអត្ថបទ PDF ផ្ទាល់ បន្ថែមប្រអប់អក្សរ រូបភាព និងរូបរាង។',
        to: '/#recent',
        execution: 'Local / Server',
        icon: 'PenTool',
      },
      {
        id: 'viewer',
        label: 'PDF Reader',
        labelKm: 'កម្មវិធីអាន PDF',
        description: 'Read, search, inspect outline bookmarks, and print any PDF.',
        descriptionKm: 'អាន ស្វែងរក មើលមាតិកា និងបោះពុម្ពឯកសារ PDF។',
        to: '/#recent',
        execution: 'Local',
        icon: 'BookOpen',
      },
      {
        id: 'watermark',
        label: 'Watermarks & Layout',
        labelKm: 'សញ្ញាទឹក និងប្លង់ទំព័រ',
        description: 'Add text or image watermarks, headers, footers, page numbers, and crop.',
        descriptionKm: 'បន្ថែមសញ្ញាទឹក បឋមកថា បាតកថា លេខទំព័រ និងកាត់គែម។',
        to: '/tools/customize',
        execution: 'Local',
        icon: 'Sparkles',
      },
    ],
  },
  {
    id: 'convert',
    name: 'Convert',
    nameKm: 'បម្លែងឯកសារ',
    description: 'Convert between PDF, images, Office formats, HTML, and structured text.',
    descriptionKm: 'បម្លែងរវាង PDF រូបភាព ឯកសារ Office HTML និងអត្ថបទ។',
    tools: [
      {
        id: 'pdf-to-word',
        label: 'PDF to Word',
        labelKm: 'PDF ទៅ Word',
        description: 'Export PDF documents to editable Microsoft Word (.docx).',
        descriptionKm: 'បម្លែង PDF ទៅជាឯកសារ Microsoft Word (.docx)។',
        to: '/tools/convert?direction=pdf-to-doc&format=docx',
        execution: 'Server',
        icon: 'FileText',
      },
      {
        id: 'pdf-to-excel',
        label: 'PDF to Excel',
        labelKm: 'PDF ទៅ Excel',
        description: 'Extract tables directly into Microsoft Excel (.xlsx) spreadsheets.',
        descriptionKm: 'ទាញយកតារាងពី PDF ទៅជា Microsoft Excel (.xlsx)។',
        to: '/tools/convert?direction=pdf-to-doc&format=xlsx',
        execution: 'Server',
        icon: 'Table',
      },
      {
        id: 'pdf-to-powerpoint',
        label: 'PDF to PowerPoint',
        labelKm: 'PDF ទៅ PowerPoint',
        description: 'Convert PDF pages into presentation slides (.pptx).',
        descriptionKm: 'បម្លែងទំព័រ PDF ទៅជាស្លាយ PowerPoint (.pptx)។',
        to: '/tools/convert?direction=pdf-to-doc&format=pptx',
        execution: 'Server',
        icon: 'Presentation',
      },
      {
        id: 'office-to-pdf',
        label: 'Office to PDF',
        labelKm: 'Office ទៅ PDF',
        description: 'Convert Word, Excel, and PowerPoint files into PDF.',
        descriptionKm: 'បម្លែង Word Excel និង PowerPoint ទៅជា PDF។',
        to: '/tools/convert?direction=office-to-pdf',
        execution: 'Server',
        icon: 'FileSpreadsheet',
      },
      {
        id: 'pdf-to-image',
        label: 'PDF to JPG / PNG',
        labelKm: 'PDF ទៅ JPG / PNG',
        description: 'Render PDF pages to high-resolution PNG or JPEG archives.',
        descriptionKm: 'បម្លែងទំព័រ PDF ទៅជារូបភាព PNG ឬ JPEG កម្រិតច្បាស់។',
        to: '/tools/convert?direction=pdf-to-image',
        execution: 'Server',
        icon: 'Image',
      },
      {
        id: 'images-to-pdf',
        label: 'Images to PDF',
        labelKm: 'រូបភាពទៅ PDF',
        description: 'Assemble multiple PNG, JPEG, or WebP images into a PDF.',
        descriptionKm: 'បញ្ចូលរូបភាព PNG JPEG ឬ WebP ទៅជា PDF។',
        to: '/tools/convert?direction=images-to-pdf',
        execution: 'Server',
        icon: 'Images',
      },
      {
        id: 'extract-text',
        label: 'PDF to TXT / HTML',
        labelKm: 'PDF ទៅ TXT / HTML',
        description: 'Extract plain text or structured semantic HTML from PDFs.',
        descriptionKm: 'ទាញយកអត្ថបទសុទ្ធ ឬ HTML ពីឯកសារ PDF។',
        to: '/tools/convert?direction=pdf-to-doc',
        execution: 'Server',
        icon: 'FileCode2',
      },
      {
        id: 'pdf-to-pdfa',
        label: 'PDF to PDF/A',
        labelKm: 'PDF ទៅ PDF/A',
        description: 'Convert to ISO-archivable PDF/A-1b or PDF/A-2b with embedded sRGB ICC profile.',
        descriptionKm: 'បម្លែង PDF ទៅជា PDF/A-1b ឬ PDF/A-2b សម្រាប់រក្សាទុករយៈពេលវែង។',
        to: '/tools/pdfa',
        execution: 'Server',
        icon: 'Archive',
      },
    ],
  },
  {
    id: 'optimize',
    name: 'Optimize',
    nameKm: 'បង្ហាប់ និងកែលម្អ',
    description: 'Reduce file size, repair damaged PDFs, or compare document revisions.',
    descriptionKm: 'កាត់បន្ថយទំហំ ជួសជុលឯកសារខូច និងប្រៀបធៀបកំណែ PDF។',
    tools: [
      {
        id: 'compress',
        label: 'Compress PDF',
        labelKm: 'បង្ហាប់ PDF',
        description: 'Reduce PDF size with Compact, Balanced, or Lossless presets.',
        descriptionKm: 'បង្រួមទំហំ PDF ជាមួយជម្រើស Compact, Balanced ឬ Lossless។',
        to: '/tools/compress',
        execution: 'Server',
        icon: 'Minimize2',
      },
      {
        id: 'repair',
        label: 'Repair PDF',
        labelKm: 'ជួសជុល PDF',
        description: 'Recover corrupted PDF cross-reference tables, headers, and damaged streams.',
        descriptionKm: 'ជួសជុល និងស្តារឯកសារ PDF ដែលខូចឬបើកមិនបាន។',
        to: '/tools/repair',
        execution: 'Server',
        icon: 'Wrench',
      },
      {
        id: 'compare',
        label: 'Compare PDF',
        labelKm: 'ប្រៀបធៀប PDF',
        description: 'Compare two PDFs side-by-side with highlighted pixel and text diffs.',
        descriptionKm: 'ប្រៀបធៀបឯកសារ PDF ពីរដើម្បីមើលភាពខុសគ្នានៃអត្ថបទ និងទំព័រ។',
        to: '/tools/compare',
        execution: 'Server',
        icon: 'GitCompare',
      },
    ],
  },
  {
    id: 'security',
    name: 'Security',
    nameKm: 'សុវត្ថិភាព',
    description: 'AES-256 encryption, authorized unlocking, metadata cleanup, and permanent redaction.',
    descriptionKm: 'ការពារដោយពាក្យសម្ងាត់ AES-256 ដោះសោ លុបទិន្នន័យមេតា និងលុបខ្លឹមសារសម្ងាត់។',
    tools: [
      {
        id: 'protect',
        label: 'Protect PDF',
        labelKm: 'ការពារ PDF',
        description: 'Encrypt with AES-256 user open and owner permission passwords.',
        descriptionKm: 'ចាក់សោ PDF ដោយពាក្យសម្ងាត់ AES-256 និងកំណត់សិទ្ធិ។',
        to: '/tools/security?tab=protect',
        execution: 'Server',
        icon: 'Lock',
      },
      {
        id: 'unlock',
        label: 'Unlock PDF',
        labelKm: 'ដោះសោ PDF',
        description: 'Remove password protection from authorized encrypted documents.',
        descriptionKm: 'ដកពាក្យសម្ងាត់ចេញពីឯកសារដែលមានការអនុញ្ញាត។',
        to: '/tools/security?tab=unlock',
        execution: 'Server',
        icon: 'Unlock',
      },
      {
        id: 'redact',
        label: 'Redact PDF',
        labelKm: 'លុបខ្លឹមសារសម្ងាត់',
        description: 'Permanently destroy sensitive text and graphics with zero leakage.',
        descriptionKm: 'លុបអត្ថបទ និងរូបភាពសម្ងាត់ជាអចិន្ត្រៃយ៍ដោយគ្មានការលេចធ្លាយ។',
        to: '/tools/security?tab=redact',
        execution: 'Server',
        icon: 'Eraser',
      },
      {
        id: 'metadata',
        label: 'Remove metadata',
        labelKm: 'លុបទិន្នន័យមេតា',
        description: 'Purge document info, author, title, and tracking XMP tags.',
        descriptionKm: 'សម្អាតព័ត៌មានអ្នកនិពន្ធ ចំណងជើង និង XMP tags។',
        to: '/tools/security?tab=metadata',
        execution: 'Server',
        icon: 'ShieldAlert',
      },
    ],
  },
  {
    id: 'sign',
    name: 'Sign & Forms',
    nameKm: 'ចុះហត្ថលេខា និងទម្រង់',
    description: 'Draw/type signatures, fill or create AcroForm fields, and apply PKCS#7 certificates.',
    descriptionKm: 'គូរ ឬវាយហត្ថលេខា បំពេញ ឬបង្កើតទម្រង់ និងចុះហត្ថលេខាឌីជីថល។',
    tools: [
      {
        id: 'sign',
        label: 'Sign PDF',
        labelKm: 'ចុះហត្ថលេខា PDF',
        description: 'Place visual signatures or cryptographic PKCS#7 digital signatures.',
        descriptionKm: 'ដាក់ហត្ថលេខារូបភាព ឬហត្ថលេខាឌីជីថល PKCS#7។',
        to: '/tools/forms-sign?tab=visual-sign',
        execution: 'Local / Server',
        icon: 'Signature',
      },
      {
        id: 'forms',
        label: 'Forms & AcroFields',
        labelKm: 'ទម្រង់ PDF',
        description: 'Inspect, create, fill, and flatten interactive PDF form fields.',
        descriptionKm: 'ពិនិត្យ បង្កើត បំពេញ និងបង្រួមប្រអប់ទម្រង់ PDF។',
        to: '/tools/forms-sign?tab=forms',
        execution: 'Server',
        icon: 'FileCheck2',
      },
    ],
  },
  {
    id: 'ocr',
    name: 'OCR',
    nameKm: 'ស្កេនអក្សរ OCR',
    description: 'Khmer & English scan recognition and searchable PDF generation.',
    descriptionKm: 'ស្កេនអក្សរខ្មែរ និងអង់គ្លេសពីឯកសារស្កេន ដើម្បីអាចស្វែងរកបាន។',
    tools: [
      {
        id: 'ocr',
        label: 'OCR (Khmer & English)',
        labelKm: 'ស្កេនអក្សរ OCR (ខ្មែរ / អង់គ្លេស)',
        description: 'Detect scanned pages and generate searchable PDF text layers.',
        descriptionKm: 'រកទំព័រស្កេន និងបង្កើតស្រទាប់អត្ថបទដែលអាចស្វែងរកបាន។',
        to: '/tools/ocr',
        execution: 'Server',
        icon: 'ScanText',
      },
    ],
  },
  {
    id: 'batch',
    name: 'Batch',
    nameKm: 'ដំណើរការច្រើនឯកសារ',
    description: 'Process multiple PDF documents together into a single ZIP archive.',
    descriptionKm: 'ដំណើរការឯកសារ PDF ច្រើនក្នុងពេលតែមួយ ហើយទាញយកជា ZIP។',
    tools: [
      {
        id: 'batch-workflow',
        label: 'Batch processing',
        labelKm: 'ដំណើរការច្រើនឯកសារ',
        description: 'Compress, rotate, watermark, or convert multiple PDFs into a ZIP.',
        descriptionKm: 'បង្ហាប់ បង្វិល ដាក់សញ្ញាទឹក ឬបម្លែង PDF ច្រើនជា ZIP។',
        to: '/tools/batch',
        execution: 'Server',
        icon: 'FolderKanban',
      },
    ],
  },
];

export function matchingGroups(search: string): ToolGroup[] {
  const term = search.toLowerCase().trim();
  if (!term) return [...toolGroups];
  return toolGroups
    .map(group => {
      const groupMatches = `${group.name} ${group.nameKm} ${group.description}`.toLowerCase().includes(term);
      const matchingTools = groupMatches
        ? group.tools
        : group.tools.filter(t => `${t.label} ${t.labelKm} ${t.description} ${t.descriptionKm}`.toLowerCase().includes(term));
      return matchingTools.length ? { ...group, tools: matchingTools } : null;
    })
    .filter((group): group is ToolGroup => group !== null);
}
