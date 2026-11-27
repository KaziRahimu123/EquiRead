"use client";

import { useState } from "react";
import {
  FileUploaderDropContainer,
  FileUploaderItem,
  RadioButtonGroup,
  RadioButton,
  TextInput,
  Button,
  Tile,
  Tag,
  InlineNotification,
} from "@carbon/react";
import {
  DocumentAdd,
  CheckmarkFilled,
  DocumentPdf,
} from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

const improvements = [
  "Clear headings so screen readers can jump between sections",
  "Natural reading order from top to bottom",
  "Helpful descriptions added to every image and chart",
  "Tables formatted so rows and columns make sense out loud",
  "Clear labels on every form box and button",
  "Proper document name and language set automatically",
];

export default function DocumentRemediationPage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [outputFormat, setOutputFormat] = useState("pdf");
  const [documentTitle, setDocumentTitle] = useState("");

  const handleAddFiles = (
    _: React.SyntheticEvent<HTMLElement>,
    { addedFiles }: { addedFiles: File[] }
  ) => {
    if (addedFiles && addedFiles.length > 0) {
      const file = addedFiles[0];
      setSelectedFile(file);
      if (!documentTitle) {
        setDocumentTitle(file.name.replace(/\.[^/.]+$/, ""));
      }
    }
  };

  return (
    <PageShell
      title="Make a Document Accessible"
      description="Upload a PDF, Word file, or slide deck and we will turn it into an easy-to-read version that works smoothly with screen readers."
      badge="Documents"
      badgeVariant="green"
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Create an Accessible File">
            <form
              className="flex flex-col gap-6"
              onSubmit={(e) => e.preventDefault()}
            >
              <div>
                <p
                  className="text-sm font-medium text-[#161616]"
                  style={{ marginBottom: "0.5rem" }}
                >
                  1. Choose your file (PDF, Word, or PowerPoint — up to 50 MB)
                </p>
                <div
                  style={{
                    border: "2px dashed #0f62fe",
                    backgroundColor: "#f4f4f4",
                    padding: "1rem",
                  }}
                >
                  <FileUploaderDropContainer
                    accept={[".pdf", ".docx", ".pptx"]}
                    labelText="Drop your file here, or click to choose from your computer"
                    multiple={false}
                    onAddFiles={handleAddFiles}
                  />
                </div>

                {selectedFile && (
                  <div style={{ marginTop: "1rem" }}>
                    <FileUploaderItem
                      name={selectedFile.name}
                      status="edit"
                      size="lg"
                      onDelete={() => setSelectedFile(null)}
                    />
                  </div>
                )}
              </div>

              <TextInput
                id="remediated-doc-title"
                labelText="2. Document Name"
                placeholder="e.g. Fall Semester Course Syllabus"
                helperText="Screen readers read this name out loud when someone opens your file."
                value={documentTitle}
                onChange={(e) => setDocumentTitle(e.target.value)}
              />

              <RadioButtonGroup
                legendText="3. How would you like to download it?"
                name="output-format"
                orientation="vertical"
                valueSelected={outputFormat}
                onChange={(val) => setOutputFormat(String(val))}
              >
                <RadioButton
                  id="fmt-pdf"
                  value="pdf"
                  labelText="Accessible PDF (.pdf) — Best for sharing, printing, and reading with screen readers"
                />
                <RadioButton
                  id="fmt-html"
                  value="html"
                  labelText="Web Page (.html) — Easy to read on phones and adjustable in any browser"
                />
                <RadioButton
                  id="fmt-docx"
                  value="docx"
                  labelText="Word Document (.docx) — Best if you still want to edit the text yourself"
                />
              </RadioButtonGroup>

              <div>
                <Button
                  type="submit"
                  kind="primary"
                  size="lg"
                  renderIcon={DocumentAdd}
                  disabled={!selectedFile}
                >
                  Create Accessible File
                </Button>
              </div>
            </form>
          </Card>

          <Tile className="border border-[#e0e0e0] bg-[#ffffff]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#161616]">
                Your Ready Files
              </h2>
              <Tag type="cool-gray" size="sm">
                Ready to Download
              </Tag>
            </div>
            <div style={{ marginTop: "1rem" }}>
              <InlineNotification
                kind="info"
                title="Nothing created yet:"
                subtitle="Choose a file above and click Create Accessible File to get your accessible copy."
                lowContrast
                hideCloseButton
              />
            </div>
          </Tile>
        </div>

        <aside className="flex flex-col gap-6">
          <Card title="How We Improve Your File">
            <ul className="mt-2 flex flex-col gap-2.5">
              {improvements.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 text-sm text-[#525252]"
                >
                  <CheckmarkFilled
                    size={16}
                    className="mt-0.5 shrink-0 text-[#198038]"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Files You Can Upload">
            <div className="mt-2 flex flex-wrap gap-2">
              <Tag type="red" size="md" renderIcon={DocumentPdf}>
                PDF (.pdf)
              </Tag>
              <Tag type="blue" size="md">
                Word (.docx)
              </Tag>
              <Tag type="purple" size="md">
                PowerPoint (.pptx)
              </Tag>
            </div>
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}