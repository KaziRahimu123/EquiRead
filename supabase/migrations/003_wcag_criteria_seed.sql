-- EquiRead — WCAG Criteria Seed
-- Seeds wcag_criteria with verified rows for every criterion referenced by
-- accessibility_rule_mappings (and by the citation validator).
-- Each row covers both WCAG 2.1 and WCAG 2.2 where the criterion exists in both.
-- official_source_url uses the canonical W3C Permalink format.
-- Run via: supabase db push

-- ── Helper: upsert a criterion for one version ──────────────────────────────
-- We insert all criteria for 2.2 first, then duplicate the ones that also
-- exist verbatim in 2.1 (all SC below 2.2-only additions share identical text).

-- ─────────────────────────────────────────────────────────────────────────────
-- WCAG 2.2 rows
-- ─────────────────────────────────────────────────────────────────────────────
insert into wcag_criteria (
  criterion_number, wcag_version, conformance_level,
  title, original_text, plain_language,
  official_source_url, section_anchor, verified
) values

-- 1.1.1  Non-text Content  (Level A)
('1.1.1', '2.2', 'A',
 'Non-text Content',
 'All non-text content that is presented to the user has a text alternative that serves the equivalent purpose, except for the situations listed below.',
 'Every image, icon, or non-text element must have a text description so screen-reader users understand its purpose.',
 'https://www.w3.org/TR/WCAG22/#non-text-content',
 '#non-text-content', true),

-- 1.3.1  Info and Relationships  (Level A)
('1.3.1', '2.2', 'A',
 'Info and Relationships',
 'Information, structure, and relationships conveyed through presentation can be programmatically determined or are available in text.',
 'Structure visible on the page (headings, lists, labels) must also be available to assistive technologies.',
 'https://www.w3.org/TR/WCAG22/#info-and-relationships',
 '#info-and-relationships', true),

-- 1.3.6  Identify Purpose  (Level AAA — referenced by region rule)
('1.3.6', '2.2', 'AAA',
 'Identify Purpose',
 'In content implemented using markup languages, the purpose of User Interface Components, icons, and regions can be programmatically determined.',
 'Landmark regions and UI components must expose their purpose so assistive technologies can help users navigate.',
 'https://www.w3.org/TR/WCAG22/#identify-purpose',
 '#identify-purpose', true),

-- 1.4.3  Contrast (Minimum)  (Level AA)
('1.4.3', '2.2', 'AA',
 'Contrast (Minimum)',
 'The visual presentation of text and images of text has a contrast ratio of at least 4.5:1.',
 'Normal-sized text must have a colour contrast ratio of at least 4.5:1 against its background.',
 'https://www.w3.org/TR/WCAG22/#contrast-minimum',
 '#contrast-minimum', true),

-- 1.4.6  Contrast (Enhanced)  (Level AAA)
('1.4.6', '2.2', 'AAA',
 'Contrast (Enhanced)',
 'The visual presentation of text and images of text has a contrast ratio of at least 7:1.',
 'For enhanced accessibility, text must have a colour contrast ratio of at least 7:1.',
 'https://www.w3.org/TR/WCAG22/#contrast-enhanced',
 '#contrast-enhanced', true),

-- 2.1.1  Keyboard  (Level A)
('2.1.1', '2.2', 'A',
 'Keyboard',
 'All functionality of the content is operable through a keyboard interface without requiring specific timings for individual keystrokes.',
 'All interactive features must work using a keyboard alone — no mouse required.',
 'https://www.w3.org/TR/WCAG22/#keyboard',
 '#keyboard', true),

-- 2.4.1  Bypass Blocks  (Level A)
('2.4.1', '2.2', 'A',
 'Bypass Blocks',
 'A mechanism is available to bypass blocks of content that are repeated on multiple Web pages.',
 'Pages must provide a way (e.g. skip-nav link) for keyboard users to skip repeated navigation.',
 'https://www.w3.org/TR/WCAG22/#bypass-blocks',
 '#bypass-blocks', true),

-- 2.4.2  Page Titled  (Level A)
('2.4.2', '2.2', 'A',
 'Page Titled',
 'Web pages have titles that describe topic or purpose.',
 'Every page must have a descriptive <title> element that identifies its content.',
 'https://www.w3.org/TR/WCAG22/#page-titled',
 '#page-titled', true),

-- 2.4.4  Link Purpose (In Context)  (Level A)
('2.4.4', '2.2', 'A',
 'Link Purpose (In Context)',
 'The purpose of each link can be determined from the link text alone or from the link text together with its programmatically determined link context.',
 'Link text must describe the destination or purpose of the link so users know where it leads.',
 'https://www.w3.org/TR/WCAG22/#link-purpose-in-context',
 '#link-purpose-in-context', true),

-- 2.4.7  Focus Visible  (Level AA)
('2.4.7', '2.2', 'AA',
 'Focus Visible',
 'Any keyboard operable user interface has a mode of operation where the keyboard focus indicator is visible.',
 'When users navigate with a keyboard, the focused element must have a clearly visible focus indicator.',
 'https://www.w3.org/TR/WCAG22/#focus-visible',
 '#focus-visible', true),

-- 2.4.11  Focus Not Obscured (Minimum)  (Level AA — WCAG 2.2 new)
('2.4.11', '2.2', 'AA',
 'Focus Not Obscured (Minimum)',
 'When a user interface component receives keyboard focus, the component is not entirely hidden due to author-created content.',
 'Sticky headers, footers, or overlays must not fully cover the focused element.',
 'https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum',
 '#focus-not-obscured-minimum', true),

-- 3.1.1  Language of Page  (Level A)
('3.1.1', '2.2', 'A',
 'Language of Page',
 'The default human language of each Web page can be programmatically determined.',
 'The <html> element must carry a valid lang attribute so assistive technologies use the correct language.',
 'https://www.w3.org/TR/WCAG22/#language-of-page',
 '#language-of-page', true),

-- 3.3.2  Labels or Instructions  (Level A)
('3.3.2', '2.2', 'A',
 'Labels or Instructions',
 'Labels or instructions are provided when content requires user input.',
 'Form fields must have visible labels or clear instructions so users know what to enter.',
 'https://www.w3.org/TR/WCAG22/#labels-or-instructions',
 '#labels-or-instructions', true),

-- 4.1.2  Name, Role, Value  (Level A)
('4.1.2', '2.2', 'A',
 'Name, Role, Value',
 'For all user interface components, the name and role can be programmatically determined; states, properties, and values that can be set by the user can be programmatically determined.',
 'Every interactive control must expose its name, role, and state to assistive technologies.',
 'https://www.w3.org/TR/WCAG22/#name-role-value',
 '#name-role-value', true)

on conflict (criterion_number, wcag_version) do update set
  title               = excluded.title,
  original_text       = excluded.original_text,
  plain_language      = excluded.plain_language,
  official_source_url = excluded.official_source_url,
  section_anchor      = excluded.section_anchor,
  verified            = excluded.verified,
  updated_at          = now();

-- ─────────────────────────────────────────────────────────────────────────────
-- WCAG 2.1 rows  (identical text, different base URL — no 2.4.11 as it's new in 2.2)
-- ─────────────────────────────────────────────────────────────────────────────
insert into wcag_criteria (
  criterion_number, wcag_version, conformance_level,
  title, original_text, plain_language,
  official_source_url, section_anchor, verified
) values

('1.1.1', '2.1', 'A',
 'Non-text Content',
 'All non-text content that is presented to the user has a text alternative that serves the equivalent purpose, except for the situations listed below.',
 'Every image, icon, or non-text element must have a text description so screen-reader users understand its purpose.',
 'https://www.w3.org/TR/WCAG21/#non-text-content',
 '#non-text-content', true),

('1.3.1', '2.1', 'A',
 'Info and Relationships',
 'Information, structure, and relationships conveyed through presentation can be programmatically determined or are available in text.',
 'Structure visible on the page (headings, lists, labels) must also be available to assistive technologies.',
 'https://www.w3.org/TR/WCAG21/#info-and-relationships',
 '#info-and-relationships', true),

('1.4.3', '2.1', 'AA',
 'Contrast (Minimum)',
 'The visual presentation of text and images of text has a contrast ratio of at least 4.5:1.',
 'Normal-sized text must have a colour contrast ratio of at least 4.5:1 against its background.',
 'https://www.w3.org/TR/WCAG21/#contrast-minimum',
 '#contrast-minimum', true),

('1.4.6', '2.1', 'AAA',
 'Contrast (Enhanced)',
 'The visual presentation of text and images of text has a contrast ratio of at least 7:1.',
 'For enhanced accessibility, text must have a colour contrast ratio of at least 7:1.',
 'https://www.w3.org/TR/WCAG21/#contrast-enhanced',
 '#contrast-enhanced', true),

('2.1.1', '2.1', 'A',
 'Keyboard',
 'All functionality of the content is operable through a keyboard interface without requiring specific timings for individual keystrokes.',
 'All interactive features must work using a keyboard alone — no mouse required.',
 'https://www.w3.org/TR/WCAG21/#keyboard',
 '#keyboard', true),

('2.4.1', '2.1', 'A',
 'Bypass Blocks',
 'A mechanism is available to bypass blocks of content that are repeated on multiple Web pages.',
 'Pages must provide a way (e.g. skip-nav link) for keyboard users to skip repeated navigation.',
 'https://www.w3.org/TR/WCAG21/#bypass-blocks',
 '#bypass-blocks', true),

('2.4.2', '2.1', 'A',
 'Page Titled',
 'Web pages have titles that describe topic or purpose.',
 'Every page must have a descriptive <title> element that identifies its content.',
 'https://www.w3.org/TR/WCAG21/#page-titled',
 '#page-titled', true),

('2.4.4', '2.1', 'A',
 'Link Purpose (In Context)',
 'The purpose of each link can be determined from the link text alone or from the link text together with its programmatically determined link context.',
 'Link text must describe the destination or purpose of the link so users know where it leads.',
 'https://www.w3.org/TR/WCAG21/#link-purpose-in-context',
 '#link-purpose-in-context', true),

('2.4.7', '2.1', 'AA',
 'Focus Visible',
 'Any keyboard operable user interface has a mode of operation where the keyboard focus indicator is visible.',
 'When users navigate with a keyboard, the focused element must have a clearly visible focus indicator.',
 'https://www.w3.org/TR/WCAG21/#focus-visible',
 '#focus-visible', true),

('3.1.1', '2.1', 'A',
 'Language of Page',
 'The default human language of each Web page can be programmatically determined.',
 'The <html> element must carry a valid lang attribute so assistive technologies use the correct language.',
 'https://www.w3.org/TR/WCAG21/#language-of-page',
 '#language-of-page', true),

('3.3.2', '2.1', 'A',
 'Labels or Instructions',
 'Labels or instructions are provided when content requires user input.',
 'Form fields must have visible labels or clear instructions so users know what to enter.',
 'https://www.w3.org/TR/WCAG21/#labels-or-instructions',
 '#labels-or-instructions', true),

('4.1.2', '2.1', 'A',
 'Name, Role, Value',
 'For all user interface components, the name and role can be programmatically determined; states, properties, and values that can be set by the user can be programmatically determined.',
 'Every interactive control must expose its name, role, and state to assistive technologies.',
 'https://www.w3.org/TR/WCAG21/#name-role-value',
 '#name-role-value', true)

on conflict (criterion_number, wcag_version) do update set
  title               = excluded.title,
  original_text       = excluded.original_text,
  plain_language      = excluded.plain_language,
  official_source_url = excluded.official_source_url,
  section_anchor      = excluded.section_anchor,
  verified            = excluded.verified,
  updated_at          = now();
