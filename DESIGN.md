# Docera visual system

Docera is a professional PDF editing and document workflow platform combining Adobe Acrobat Pro's structured desktop editing workspace with iLovePDF's direct, tool-first simplicity and full Khmer & English support.

## Direction

Operate mode: opening, reading, editing, and processing documents takes precedence over marketing presentation. The interface uses a restrained Cobalt Blue primary accent (`#294FD0`), crisp white tool and panel surfaces (`#FFFFFF`), a neutral cool-gray workspace (`#F7F8FA`), and a dedicated `#E9EBEF` document canvas so white PDF pages stand out clearly with subtle depth (`0 2px 12px rgba(0, 0, 0, 0.08)`). Dark mode shifts to a balanced charcoal-slate system (`#101217` background, `#171A21` surfaces, `#0B0D11` canvas, `#5B7CFA` primary).

## Tokens

- **Primary:** `--primary: #294FD0`, `--primary-hover: #2142B4`, `--primary-subtle: #EEF2FF`
- **Surfaces:** `--background: #F7F8FA`, `--surface: #FFFFFF`, `--editor-canvas: #E9EBEF`
- **Typography:** `--text-primary: #24262B`, `--text-secondary: #737783`, `--text-muted: #9298A4`, `--font-family: "Inter", "Kantumruy Pro", "Noto Sans Khmer", "Khmer OS Battambang", sans-serif` (plus bundled Khmer OS / Noto Khmer OpenType fonts for document rendering and editing)
- **Borders & Status:** `--border: #E2E4E9`, `--border-strong: #CDD2DB`, `--success: #26816C`, `--warning: #C07C32`, `--danger: #C93D45`
- **Radii:** `--radius-small: 4px`, `--radius-medium: 6px`, `--radius-large: 8px`
- **Workspace Dimensions:** `--header-height: 56px`, `--toolbar-height: 44px`, `--sidebar-width: 240px`, `--properties-width: 260px`, `--statusbar-height: 30px`

## Interaction & Architecture

- **Homepage & Directory:** Compact `56px` navigation header with `All Tools`, `PDF Editor`, `Recent Files`, `Templates`, `EN / ខ្មែរ` language switcher, theme toggle, and `Open File`. Immediate above-the-fold dropzone + categorized filterable tool grid (`Organize`, `Edit`, `Convert`, `Optimize`, `Security`, `Sign & Forms`, `OCR`, `Batch`) with zero marketing fluff.
- **Desktop PDF Editor:** 5-region workspace: `56px` multi-document tab header, `44px` grouped editing toolbar (`Select`, `Hand`, `Edit Text`, `Add Text`, `Image`, `Shapes`, `Annotate`, `Sign`, `Organize`, `Protect`, `OCR`), collapsible & resizable `240px` left sidebar (`Tools`, `Pages`, `Outline`, `Search`, `Comments`), center document canvas with direct on-page text editing, alignment snap guides, floating object toolbar, and right-click context menu, contextual `260px` right properties inspector (collapsing into a mobile bottom sheet on `< 900px`), and `30px` bottom status bar (`Continuous`, `Single Page`, `Two Pages`, `Fit Width`, `Fit Page`, `Actual Size 100%`, fullscreen).
- **Chained Workflows:** Processed PDF results expose a `Continue without re-uploading` bar to pass outputs directly into the Editor or another tool via session upload and `?file_id=`.
