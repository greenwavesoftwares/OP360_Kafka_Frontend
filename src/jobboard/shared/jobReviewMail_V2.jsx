import ReactDOMServer from "react-dom/server";
import EmailJobReview from "../../Email Template/EmailJobReview";
import { sendEmail } from "../../JobAssign/JobAssignAPI";
import { sendNotification } from "../../pwa/pushNotification";
import { getTenantID } from "../../UserModuleUpdated/UsermoduleApi";

/**
 * Tells the job's approver that the whole job is waiting for review: a push notification (best effort) and a mail.
 * Call it when the job moves to "Sent For Approval".
 *
 * @param {Object} job       job as returned by the job details call (needs jobName for the mail template)
 * @param {string} approver  mail id / user id of the approver
 * @throws if the mail could not be sent (the push notification failing is only logged)
 */
export async function sendJobReviewMail(job, approver) {
  if (!job || !approver) return;

  try {
    await sendNotification(await getTenantID(), approver, {
      title: "Job Review Pending",
      body: `You have a job ${job.jobName} pending for review`,
      url: "/workflow/jobReviewer",
    });
  } catch (e) {
    console.error("Push notification failed:", e);
  }

  // The template renders inside a wrapper <div> that the mail body must not contain.
  const html = ReactDOMServer.renderToString(
    <EmailJobReview data={{ ...job, forwardLink: process.env.REACT_APP_HOME }} />,
  )
    .replace(/^<div>/, "")
    .replace(/<\/div>$/, "");

  const response = await sendEmail({ toMailIds: [approver], messageSubject: "Job", htmlPage: html });
  if (response?.status !== 200) throw new Error(`Job review mail was not sent (job ${job.jobID})`);
}
