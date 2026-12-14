/**
 * Opens a Blob in a mounted <DocumentViewer hideTrigger /> (used by the mail renderer for an email's own
 * attachments). Trimmed copy of the Assignee project's AttachmentHelper.viewAttachment, without its toast service.
 */
export async function viewAttachment(fileBlob, documentViewerRef, filename) {
  try {
    await documentViewerRef?.current?.openBlob(fileBlob, filename);
  } catch (error) {
    console.error("Failed to open file", error);
  }
}
