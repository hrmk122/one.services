import { Client, TablesDB, Query, Storage, Tokens, Account, Users } from 'node-appwrite';
import { InputFile } from 'node-appwrite/file';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { ID } from 'node-appwrite';

const ENDPOINT = process.env.APPWRITE_FUNCTION_API_ENDPOINT || 'https://fra.cloud.appwrite.io/v1';
const PROJECT_ID = process.env.APPWRITE_FUNCTION_PROJECT_ID || '6b083d990027442050f3';
const DATABASE_ID = process.env.APPWRITE_DATABASE_ID || '6b0842cf00184b534974';
const REQUESTS_TABLE_ID = process.env.APPWRITE_REQUESTS_TABLE_ID || 'service_requests';
const PROFILES_TABLE_ID = process.env.APPWRITE_PROFILES_TABLE_ID || 'profiles';
const HELPDESK_TABLE_ID = process.env.APPWRITE_HELPDESK_TABLE_ID || '6b26dfdd000e0b2763cd';
const NOTIFICATION_EMAIL = process.env.HELPDESK_NOTIFICATION_EMAIL || 'oneservicessln@gmail.com';
const GMAIL_USER = process.env.GMAIL_USER || 'oneservicessln@gmail.com';
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD || '';
const DOCUMENTS_BUCKET_ID = process.env.APPWRITE_DOCUMENTS_BUCKET_ID || '6b265802001c77c6b8d9';
const API_KEY = process.env.APPWRITE_API_KEY || '';
const ADMIN_ID = process.env.ADMIN_ID || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || '';

const ALLOWED_ORIGINS = new Set([
  'https://one-servicessln.vercel.app',
  'https://oneservicessln.vercel.app',
  'https://oneservicessln-git-backup-before-admin-dashboard-mk-245e.vercel.app',
  'https://oneservices-1aix2beaf-mk-245e.vercel.app',
  'https://oneservices-jmx5pe2l8-mk-245e.vercel.app'
]);

function corsHeaders(origin = '') {
  const headers = {
    'Vary': 'Origin',
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Session, X-Appwrite-User-JWT',
    'Access-Control-Max-Age': '86400'
  };
  if (ALLOWED_ORIGINS.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function json(res, status, body, headers) {
  return res.json(body, status, headers);
}

async function sendCustomerUpdateEmail(db, row, subject, lines, log) {
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
    log?.('Customer notification email not sent: GMAIL_USER or GMAIL_APP_PASSWORD is not configured.');
    return false;
  }
  let profile = {};
  try {
    if (row.customer_id) profile = await db.getRow({ databaseId: DATABASE_ID, tableId: PROFILES_TABLE_ID, rowId: String(row.customer_id) });
  } catch (e) {
    log?.('Could not load customer profile for email: ' + (e?.message || String(e)));
  }
  const to = String(profile.email || row.customer_email || '').trim();
  if (!to) {
    log?.('Customer notification email not sent: customer email address is missing.');
    return false;
  }
  const customerName = String(profile.full_name || row.customer_name || 'Customer');
  const serviceName = String(row.service_name || row.service || 'Service Application');
  const reference = String(row.reference_number || row.$id || row.id || 'Application');
  const bodyText = ['Hello ' + customerName, '', 'There is an update to your ONE SERVICES application.', 'Service: ' + serviceName, 'Reference Number: ' + reference, '', ...lines, '', 'Please sign in to your ONE SERVICES Customer Dashboard to view the latest application details.', '', 'This is an automated notification from ONE SERVICES. Please do not reply to this email. For assistance, contact oneservicessln@gmail.com.', '', 'ONE SERVICES'].join('\n');
  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD }
    });
    await transporter.sendMail({
      from: { name: 'ONE SERVICES', address: GMAIL_USER },
      to,
      subject,
      text: bodyText
    });
    return true;
  } catch (e) {
    log?.('Customer notification email error: ' + (e?.message || String(e)));
    return false;
  }
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

function sign(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return encoded + '.' + signature;
}

function verify(token) {
  if (!token || !SESSION_SECRET || !ADMIN_ID) return false;
  const parts = String(token).split('.');
  if (parts.length !== 2) return false;

  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(parts[0]).digest();
  let actual;
  try {
    actual = Buffer.from(parts[1], 'base64url');
  } catch {
    return false;
  }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return false;

  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return payload.sub === ADMIN_ID && Number(payload.exp) > Date.now();
  } catch {
    return false;
  }
}

export default async ({ req, res, log, error }) => {
  const origin = req.headers?.origin || req.headers?.Origin || '';
  const headers = corsHeaders(origin);

  try {
    if (req.method === 'OPTIONS') return res.text('', 204, headers);
    if (req.method === 'GET') {
      return json(res, 200, { ok: true, service: 'ONE SERVICES Admin API', version: '3.1.0' }, headers);
    }
    if (req.method !== 'POST') {
      return json(res, 405, { ok: false, message: 'Method not allowed.' }, headers);
    }

    const body = req.bodyJson || {};
    const action = String(body.action || '');

    // Supports both the current admin-login.html and older admin_login clients.
    if (action === 'login' || action === 'admin_login') {
      if (!ADMIN_ID || !ADMIN_PASSWORD || !SESSION_SECRET) {
        return json(res, 500, { ok: false, message: 'Admin login configuration missing in Function Variables.' }, headers);
      }
      const suppliedId = body.adminId ?? body.admin_id ?? '';
      const suppliedPassword = body.password ?? '';
      if (!safeEqual(suppliedId, ADMIN_ID) || !safeEqual(suppliedPassword, ADMIN_PASSWORD)) {
        return json(res, 401, { ok: false, message: 'Invalid Admin ID or Password.' }, headers);
      }
      const expiresAt = Date.now() + 6 * 60 * 60 * 1000;
      const token = sign({ sub: ADMIN_ID, exp: expiresAt });
      return json(res, 200, { ok: true, token, expiresAt, expires_in: 21600, adminId: ADMIN_ID }, headers);
    }


    if (action === 'customer_check_deleted_email') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!email || email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
        return json(res, 400, { ok: false, message: 'A valid email address is required.' }, headers);
      }
      if (!API_KEY) return json(res, 500, { ok: false, message: 'Server configuration missing: APPWRITE_API_KEY.' }, headers);
      const checkClient = new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(API_KEY);
      const checkDb = new TablesDB(checkClient);
      const matches = await checkDb.listRows({
        databaseId: DATABASE_ID,
        tableId: PROFILES_TABLE_ID,
        queries: [Query.equal('email', email), Query.limit(100)]
      });
      const matchedProfiles = matches.rows || [];
      // If the customer has since registered again, their new active profile
      // takes precedence over the archived deleted profile with the same email.
      const hasActiveProfile = matchedProfiles.some(row => String(row.role || '').toLowerCase() !== 'deleted_customer');
      const hasOnlyArchivedProfile = matchedProfiles.length > 0 && !hasActiveProfile;
      if (matchedProfiles.length === 0) return json(res, 404, { ok: false, accountNotFound: true, message: 'This email is not verified.' }, headers);
      if (hasOnlyArchivedProfile) return json(res, 403, { ok: false, deletedAccount: true, message: 'This account was permanently deleted. Please register a new account to use ONE SERVICES.' }, headers);
      return json(res, 200, { ok: true, deletedAccount: false }, headers);
    }

    if(action==='customer_send_helpdesk'||action==='customer_list_helpdesk'){const userJwt=String(body.user_jwt||req.headers?.['x-appwrite-user-jwt']||req.headers?.['X-Appwrite-User-JWT']||'');if(!userJwt)return json(res,401,{ok:false,message:'Customer login required.'},headers);const userClient=new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setJWT(userJwt);const authUser=await new Account(userClient).get();if(!API_KEY)return json(res,500,{ok:false,message:'Server configuration missing: APPWRITE_API_KEY.'},headers);const hdb=new TablesDB(new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(API_KEY));if(action==='customer_send_helpdesk'){const subject=String(body.subject||'').trim().slice(0,200),message=String(body.message||'').trim().slice(0,5000),requestId=String(body.request_id||'').trim().slice(0,100);if(!subject||!message)return json(res,400,{ok:false,message:'Subject and message are required.'},headers);let profile={};try{profile=await hdb.getRow({databaseId:DATABASE_ID,tableId:PROFILES_TABLE_ID,rowId:authUser.$id});}catch{}const row=await hdb.createRow({databaseId:DATABASE_ID,tableId:HELPDESK_TABLE_ID,rowId:ID.unique(),data:{customer_id:authUser.$id,customer_name:String(profile.full_name||authUser.name||'Customer').slice(0,150),customer_email:String(authUser.email||profile.email||'').slice(0,254),request_id:requestId,subject,message,sender_type:'customer',status:'open',admin_seen:false}});let emailNotified=false;if(RESEND_API_KEY&&EMAIL_FROM){try{const mail=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:EMAIL_FROM,to:[NOTIFICATION_EMAIL],subject:'ONE SERVICES Help Desk: '+subject,text:'New Help Desk message\nCustomer: '+(profile.full_name||authUser.name||'Customer')+'\nEmail: '+(authUser.email||'')+'\nRequest ID: '+requestId+'\n\n'+message})});emailNotified=mail.ok;}catch(e){log?.('Help Desk email error: '+(e?.message||String(e)));}}return json(res,201,{ok:true,row,emailNotified},headers);}const result=await hdb.listRows({databaseId:DATABASE_ID,tableId:HELPDESK_TABLE_ID,queries:[Query.equal('customer_id',authUser.$id),Query.orderDesc('$createdAt'),Query.limit(100)]});const cutoff=Date.now()-24*60*60*1000;const fresh=[];for(const row of (result.rows||[])){if(Date.parse(row.$createdAt||0)<cutoff){try{await hdb.deleteRow({databaseId:DATABASE_ID,tableId:HELPDESK_TABLE_ID,rowId:row.$id});}catch(e){log?.('Help Desk expiry cleanup: '+(e?.message||String(e)));}}else fresh.push(row);}return json(res,200,{ok:true,rows:fresh},headers);}
    // Delete customer source uploads, retain application/payment history, disable Auth login.
    if (action === 'customer_delete_account') {
      const userJwt = req.headers?.['x-appwrite-user-jwt'] || req.headers?.['X-Appwrite-User-JWT'] || String(body.userJwt || '').trim();
      if (!userJwt) return json(res, 401, { ok: false, message: 'Customer login required.' }, headers);
      if (!API_KEY) return json(res, 500, { ok: false, message: 'Server configuration missing: APPWRITE_API_KEY.' }, headers);
      const authClient = new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setJWT(userJwt);
      const authUser = await new Account(authClient).get();
      const adminClient = new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(API_KEY);
      const deleteDb = new TablesDB(adminClient), deleteStorage = new Storage(adminClient), users = new Users(adminClient);
      const profile = await deleteDb.getRow({ databaseId: DATABASE_ID, tableId: PROFILES_TABLE_ID, rowId: authUser.$id });
      if (String(profile.role || '').toLowerCase() === 'deleted_customer') return json(res, 200, { ok: true, alreadyDeleted: true }, headers);
      // Read every owned application, not just the first page, so no customer source upload is missed.
      const ownedRows = [];
      let cursor = '';
      while (true) {
        const queries = [Query.equal('customer_id', authUser.$id), Query.orderAsc('$createdAt'), Query.limit(500)];
        if (cursor) queries.push(Query.cursorAfter(cursor));
        const page = await deleteDb.listRows({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, queries });
        const pageRows = page.rows || [];
        ownedRows.push(...pageRows);
        if (pageRows.length < 500) break;
        cursor = String(pageRows[pageRows.length - 1].$id || '');
        if (!cursor) throw new Error('Could not continue customer application pagination safely.');
      }
      const fileIds = new Set();
      for (const row of ownedRows) {
        const section = String(row.details || '').split(/Uploaded Documents \(private\):/i)[1] || '';
        for (const match of section.matchAll(/fileId:\s*([A-Za-z0-9][A-Za-z0-9._-]*)/g)) fileIds.add(match[1]);
      }
      const failed = [];
      for (const fileId of fileIds) {
        try { await deleteStorage.deleteFile({ bucketId: DOCUMENTS_BUCKET_ID, fileId }); }
        catch (e) { if (Number(e?.code) !== 404) failed.push(fileId); }
      }
      if (failed.length) return json(res, 500, { ok: false, message: 'Some uploaded documents could not be deleted. Account was not disabled; please contact support.', failedFiles: failed.length }, headers);
      for (const row of ownedRows) {
        const oldDetails = String(row.details || '');
        const details = oldDetails.replace(/\n*Uploaded Documents \(private\):[\s\S]*$/i, '').trim();
        if (details !== oldDetails) await deleteDb.updateRow({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, rowId: row.$id, data: { details } });
      }
      // Disable the Appwrite Auth user before marking the profile deleted.
      // Verify the server-side status so the API never reports success while login is still enabled.
      const disabledUser = await users.updateStatus({ userId: authUser.$id, status: false });
      if (disabledUser?.status !== false) {
        throw new Error('Appwrite did not confirm that customer login was disabled. Account deletion is incomplete.');
      }
      await users.deleteSessions({ userId: authUser.$id });
      const verifiedUser = await users.get({ userId: authUser.$id });
      if (verifiedUser?.status !== false) {
        throw new Error('Customer login is still active in Appwrite. Account deletion was not completed.');
      }
      await deleteDb.updateRow({ databaseId: DATABASE_ID, tableId: PROFILES_TABLE_ID, rowId: authUser.$id, data: { role: 'deleted_customer' } });
      // Permanently remove only the old Auth identity so the same email can be
      // registered again with a fresh Auth user ID. The profile archive and all
      // application/payment rows are intentionally retained for Admin history.
      await users.delete({ userId: authUser.$id });
      return json(res, 200, { ok: true, loginDisabled: true, authIdentityRemoved: true, deletedDocuments: fileIds.size, retainedApplications: ownedRows.length }, headers);
    }

    // Customer payment submission and final-document access are authenticated with an Appwrite user JWT.
    if (action === 'customer_submit_payment' || action === 'customer_download_final' || action === 'customer_delete_uploaded_document') {
      const userJwt = req.headers?.['x-appwrite-user-jwt'] || req.headers?.['X-Appwrite-User-JWT'] || String(body.userJwt || '').trim();
      if (!userJwt) return json(res, 401, { ok: false, message: 'Customer login required.' }, headers);
      const userClient = new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setJWT(userJwt);
      const userAccount = new Account(userClient);
      const authUser = await userAccount.get();
      const serviceClient = new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(API_KEY);
      const userDb = new TablesDB(serviceClient);
      const userTokens = new Tokens(serviceClient);
      const rowId = String(body.rowId || '').trim();
      if (!rowId) return json(res, 400, { ok: false, message: 'Request ID is required.' }, headers);
      const row = await userDb.getRow({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, rowId });
      if (String(row.customer_id || '') !== String(authUser.$id)) return json(res, 403, { ok: false, message: 'This request does not belong to your account.' }, headers);
      if (action === 'customer_delete_uploaded_document') {
        const fileId = String(body.fileId || '').trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/.test(fileId)) return json(res, 400, { ok: false, message: 'Invalid uploaded document ID.' }, headers);
        // Only allow deletion while Pending; Admin review/work locks source documents.
        if (!['completed', 'rejected'].includes(String(row.status || '').toLowerCase())) return json(res, 403, { ok: false, message: 'Uploaded documents can be deleted only after the application is Completed or Rejected.' }, headers);
        const oldDetails = String(row.details || '');
        const privatePart = oldDetails.split(/Uploaded Documents \(private\):/i)[1] || '';
        const ownedFile = privatePart.split(/\r?\n/).some(line => {
          const match = line.match(/fileId:\s*([A-Za-z0-9][A-Za-z0-9._-]*)/);
          return match && match[1] === fileId;
        });
        if (!ownedFile) return json(res, 404, { ok: false, message: 'This document is not attached to your application.' }, headers);
        const lines = oldDetails.split(/\r?\n/).filter(line => {
          const match = line.match(/^\s*\d+\.\s*.*\|\s*fileId:\s*([A-Za-z0-9][A-Za-z0-9._-]*)/);
          return !(match && match[1] === fileId);
        });
        const updatedDetails = lines.join('\n').replace(/Uploaded Documents \(private\):\s*(?=\n|$)/i, '').replace(/\n{3,}/g, '\n\n').trim();
        const deleteStorage = new Storage(new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(API_KEY));
        try { await deleteStorage.deleteFile({ bucketId: DOCUMENTS_BUCKET_ID, fileId }); } catch (e) { if (Number(e?.code) !== 404) throw e; }
        if (updatedDetails !== oldDetails) await userDb.updateRow({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, rowId, data: { details: updatedDetails } });
        return json(res, 200, { ok: true, permanentlyDeleted: true, applicationHistoryRetained: true }, headers);
      }
      if (action === 'customer_submit_payment') {
        const utr = String(body.utr || '').trim();
        if (String(row.status || '').toLowerCase() !== 'accepted') return json(res, 403, { ok: false, message: 'Payment is available only after the admin accepts the application and submits the amount.' }, headers);
        const serviceCharge = Number(row.service_charge), applicationFee = Number(row.application_fee), totalAmount = Number(row.total_amount);
        if (![serviceCharge, applicationFee, totalAmount].every(Number.isFinite) || serviceCharge < 0 || applicationFee < 0 || totalAmount <= 0 || Math.abs(totalAmount - serviceCharge - applicationFee) > 0.01) return json(res, 403, { ok: false, message: 'Payment is not available until the admin submits the service charge and application fee.' }, headers);
        if (!/^[A-Za-z0-9-]{6,40}$/.test(utr)) return json(res, 400, { ok: false, message: 'Enter a valid UTR / transaction ID (6–40 letters or numbers).' }, headers);
        if (String(row.payment_status || '').toLowerCase() === 'verified') return json(res, 409, { ok: false, message: 'Payment is already verified.' }, headers);
        await userDb.updateRow({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, rowId, data: { transaction_id: utr, payment_status: 'submitted' } });
        return json(res, 200, { ok: true, message: 'UTR submitted. Admin verification is pending.' }, headers);
      }
      if (String(row.payment_status || '').toLowerCase() !== 'verified') return json(res, 403, { ok: false, message: 'Final document is locked until payment is verified.' }, headers);
      const fileId = String(row.pdf_url || '').trim();
      if (!fileId) return json(res, 404, { ok: false, message: 'Final document has not been uploaded yet.' }, headers);
      const expire = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const token = await userTokens.createFileToken({ bucketId: DOCUMENTS_BUCKET_ID, fileId, expire });
      const fileUrl = ENDPOINT + '/storage/buckets/' + encodeURIComponent(DOCUMENTS_BUCKET_ID) + '/files/' + encodeURIComponent(fileId) + '/download?project=' + encodeURIComponent(PROJECT_ID) + '&token=' + encodeURIComponent(token.secret);
      return json(res, 200, { ok: true, downloadUrl: fileUrl }, headers);
    }

    const sessionToken = req.headers?.['x-admin-session'] || req.headers?.['X-Admin-Session'] || '';
    if (!verify(sessionToken)) {
      return json(res, 401, { ok: false, message: 'Admin session expired. Please login again.' }, headers);
    }

    if (action === 'verify_session') {
      return json(res, 200, { ok: true, adminId: ADMIN_ID }, headers);
    }

    if (!API_KEY) {
      return json(res, 500, { ok: false, message: 'Server configuration missing: APPWRITE_API_KEY.' }, headers);
    }

    const client = new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(API_KEY);
    const db = new TablesDB(client);
    const storage = new Storage(client);
    const tokens = new Tokens(client);

    if(action==='admin_mark_helpdesk_seen'){const result=await db.listRows({databaseId:DATABASE_ID,tableId:HELPDESK_TABLE_ID,queries:[Query.equal('sender_type','customer'),Query.limit(200)]});let marked=0;for(const row of (result.rows||[])){if(row.admin_seen!==true){await db.updateRow({databaseId:DATABASE_ID,tableId:HELPDESK_TABLE_ID,rowId:row.$id,data:{admin_seen:true}});marked++;}}return json(res,200,{ok:true,marked},headers);}if(action==='admin_list_helpdesk'){const result=await db.listRows({databaseId:DATABASE_ID,tableId:HELPDESK_TABLE_ID,queries:[Query.orderDesc('$createdAt'),Query.limit(200)]});const cutoff=Date.now()-24*60*60*1000;const fresh=[];for(const row of (result.rows||[])){if(Date.parse(row.$createdAt||0)<cutoff){try{await db.deleteRow({databaseId:DATABASE_ID,tableId:HELPDESK_TABLE_ID,rowId:row.$id});}catch(e){log?.('Help Desk expiry cleanup: '+(e?.message||String(e)));}}else fresh.push(row);}return json(res,200,{ok:true,rows:fresh},headers);}if(action==='admin_reply_helpdesk'){const rowId=String(body.rowId||'').trim(),reply=String(body.reply||'').trim().slice(0,5000);if(!rowId||!reply)return json(res,400,{ok:false,message:'Message ID and reply are required.'},headers);const row=await db.updateRow({databaseId:DATABASE_ID,tableId:HELPDESK_TABLE_ID,rowId,data:{admin_reply:reply,status:'replied',replied_at:new Date().toISOString()}});return json(res,200,{ok:true,row},headers);}
    if (action === 'admin_release_naresh_deleted_email') {
      // One-time, narrowly scoped cleanup for the already-deleted Naresh account.
      // Never delete the archived profile or any application/payment history.
      const targetUserId = '6b27c7340018d8aae660';
      const targetEmail = 'hrmadhu953589@gmail.com';
      const profile = await db.getRow({ databaseId: DATABASE_ID, tableId: PROFILES_TABLE_ID, rowId: targetUserId });
      if (String(profile.role || '').toLowerCase() !== 'deleted_customer') {
        return json(res, 409, { ok: false, message: 'Safety check failed: this profile is not marked deleted.' }, headers);
      }
      const users = new Users(client);
      let oldUser;
      try { oldUser = await users.get({ userId: targetUserId }); }
      catch (e) {
        if (Number(e?.code) === 404) return json(res, 200, { ok: true, alreadyReleased: true, retainedProfile: true }, headers);
        throw e;
      }
      if (String(oldUser.email || '').toLowerCase() !== targetEmail || oldUser.status !== false) {
        return json(res, 409, { ok: false, message: 'Safety check failed: Auth email or disabled status does not match the archived account.' }, headers);
      }
      let cursor = '';
      let checked = 0;
      while (true) {
        const queries = [Query.equal('customer_id', targetUserId), Query.limit(500)];
        if (cursor) queries.push(Query.cursorAfter(cursor));
        const page = await db.listRows({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, queries });
        const rows = page.rows || [];
        checked += rows.length;
        for (const row of rows) {
          if (/Uploaded Documents \\(private\\):/i.test(String(row.details || '')) || /fileId:\\s*[A-Za-z0-9][A-Za-z0-9._-]*/.test(String(row.details || ''))) {
            return json(res, 409, { ok: false, message: 'Safety check stopped: an uploaded-document reference remains in application history. No account data was changed.' }, headers);
          }
        }
        if (rows.length < 500) break;
        cursor = String(rows[rows.length - 1].$id || '');
        if (!cursor) throw new Error('Could not safely verify all archived applications.');
      }
      await users.delete({ userId: targetUserId });
      return json(res, 200, { ok: true, emailReleased: true, retainedProfile: true, retainedApplications: checked }, headers);
    }

    if (action === 'admin_restore_customer') {
      const userId = String(body.userId || '').trim();
      if (!userId) return json(res, 400, { ok: false, message: 'Customer ID is required.' }, headers);
      const profile = await db.getRow({ databaseId: DATABASE_ID, tableId: PROFILES_TABLE_ID, rowId: userId });
      if (String(profile.role || '').toLowerCase() !== 'deleted_customer') return json(res, 409, { ok: false, message: 'Customer account is not marked deleted.' }, headers);
      // Deleted Auth identities are intentionally not recreated by this action.
      // Historical profile and applications remain available to Admin.
      return json(res, 409, { ok: false, message: 'This customer Auth account was permanently removed after deletion. The customer must register again with the same email; historical applications remain available to Admin.' }, headers);
    }

    if (action === 'list_requests') {
      const result = await db.listRows({
        databaseId: DATABASE_ID,
        tableId: REQUESTS_TABLE_ID,
        queries: [Query.orderDesc('$createdAt'), Query.limit(100)]
      });
      // Profiles use the Appwrite Auth user ID as their row ID.
      // Enrich request data for the Admin Dashboard without exposing profile data publicly.
      const profileResult = await db.listRows({
        databaseId: DATABASE_ID,
        tableId: PROFILES_TABLE_ID,
        queries: [Query.limit(500)]
      });
      const profilesById = new Map((profileResult.rows || []).map(profile => [
        String(profile.$id || profile.id || ''),
        profile
      ]));
      const rows = (result.rows || []).map(row => {
        const profile = profilesById.get(String(row.customer_id || ''));
        return {
          ...row,
          customer_name: profile?.full_name || row.customer_name || '',
          customer_mobile: profile?.mobile || row.customer_mobile || '',
          customer_email: profile?.email || row.customer_email || '',
          account_deleted: String(profile?.role || '').toLowerCase() === 'deleted_customer'
        };
      });
      return json(res, 200, { ok: true, rows }, headers);
    }


    if (action === 'admin_list_deleted_customers') {
      const [profileResult, requestResult] = await Promise.all([
        db.listRows({ databaseId: DATABASE_ID, tableId: PROFILES_TABLE_ID, queries: [Query.limit(500)] }),
        db.listRows({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, queries: [Query.orderDesc('$createdAt'), Query.limit(500)] })
      ]);
      const deletedProfiles = (profileResult.rows || []).filter(profile =>
        String(profile.role || '').toLowerCase() === 'deleted_customer'
      );
      const requestsByCustomer = new Map();
      for (const row of (requestResult.rows || [])) {
        const customerId = String(row.customer_id || '');
        if (!customerId) continue;
        if (!requestsByCustomer.has(customerId)) requestsByCustomer.set(customerId, []);
        requestsByCustomer.get(customerId).push(row);
      }
      const rows = deletedProfiles.map(profile => ({
        ...profile,
        applications: requestsByCustomer.get(String(profile.$id || '')) || []
      })).sort((a, b) => Date.parse(b.$updatedAt || b.$createdAt || 0) - Date.parse(a.$updatedAt || a.$createdAt || 0));
      return json(res, 200, { ok: true, rows }, headers);
    }

    if (action === 'upload_final_document') {
      const rowId = String(body.rowId || '').trim();
      const fileName = String(body.fileName || 'final-application.pdf').replace(/[^A-Za-z0-9._-]/g, '_').slice(0,100);
      const encoded = String(body.fileBase64 || '');
      if (!rowId || !encoded) return json(res, 400, { ok: false, message: 'Request and PDF file are required.' }, headers);
      if (!fileName.toLowerCase().endsWith('.pdf')) return json(res, 400, { ok: false, message: 'Only PDF files are accepted.' }, headers);
      if (encoded.length > 11 * 1024 * 1024) return json(res, 413, { ok: false, message: 'PDF is too large. Maximum size is 8 MB.' }, headers);
      const row = await db.getRow({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, rowId });
      const bytes = Buffer.from(encoded, 'base64');
      if (bytes.length < 5 || bytes.subarray(0,5).toString() !== '%PDF-') return json(res, 400, { ok: false, message: 'The selected file is not a valid PDF.' }, headers);
      const uploaded = await storage.createFile({ bucketId: DOCUMENTS_BUCKET_ID, fileId: ID.unique(), file: InputFile.fromBuffer(bytes, fileName) });
      const historyMarker = '[[WORK_PROGRESS_HISTORY]]';
      const oldNote = String(row.admin_note || '');
      const oldHistoryMatch = oldNote.match(/\\[\\[WORK_PROGRESS_HISTORY\\]\\]([A-Za-z0-9+/=]+)/);
      let workHistory = [];
      if (oldHistoryMatch) { try { workHistory = JSON.parse(Buffer.from(oldHistoryMatch[1], 'base64').toString('utf8')); } catch { workHistory = []; } }
      if (!Array.isArray(workHistory)) workHistory = [];
      const priorStatus = String(row.status || 'pending').toLowerCase();
      if (priorStatus !== 'completed') workHistory.push({ from: priorStatus, to: 'completed', at: new Date().toISOString(), note: 'Final application PDF uploaded: ' + fileName });
      workHistory = workHistory.slice(-60);
      const noteWithoutHistory = oldNote.replace(/\\[\\[WORK_PROGRESS_HISTORY\\]\\][A-Za-z0-9+/=]*/g, '').trim();
      const historyEncoded = Buffer.from(JSON.stringify(workHistory), 'utf8').toString('base64');
      const completedRow = await db.updateRow({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, rowId, data: { pdf_url: uploaded.$id, status: 'completed', admin_note: (noteWithoutHistory ? noteWithoutHistory + '\\n' : '') + historyMarker + historyEncoded } });
      const emailNotified = await sendCustomerUpdateEmail(db, { ...row, ...completedRow }, 'ONE SERVICES: Application completed', ['Status: Completed', 'Your final application PDF is now available in your Customer Dashboard.'], log);
      return json(res, 200, { ok: true, fileId: uploaded.$id, status: 'completed', emailNotified }, headers);
    }

    if (action === 'create_document_download') {
      const fileId = String(body.fileId || '').trim();
      if (!fileId || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/.test(fileId)) {
        return json(res, 400, { ok: false, message: 'Invalid document file ID.' }, headers);
      }

      // Only issue a temporary download token for a file referenced by a saved customer request.
      const requests = await db.listRows({
        databaseId: DATABASE_ID,
        tableId: REQUESTS_TABLE_ID,
        queries: [Query.limit(100)]
      });
      const belongsToRequest = (requests.rows || []).some(row =>
        String(row.details || '').includes('fileId: ' + fileId)
      );
      if (!belongsToRequest) {
        return json(res, 404, { ok: false, message: 'This document is not linked to a customer request.' }, headers);
      }

      const expire = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const token = await tokens.createFileToken({
        bucketId: DOCUMENTS_BUCKET_ID,
        fileId,
        expire
      });
      const fileUrl = ENDPOINT + '/storage/buckets/' +
        encodeURIComponent(DOCUMENTS_BUCKET_ID) + '/files/' +
        encodeURIComponent(fileId);
      const tokenQuery = '?project=' + encodeURIComponent(PROJECT_ID) +
        '&token=' + encodeURIComponent(token.secret);
      const viewUrl = fileUrl + '/view' + tokenQuery;
      const downloadUrl = fileUrl + '/download' + tokenQuery;
      return json(res, 200, { ok: true, viewUrl, downloadUrl, expiresAt: expire }, headers);
    }

    if (action === 'admin_save_ao_details') {
      const rowId = String(body.rowId || '').trim();
      if (!rowId) return json(res, 400, { ok: false, message: 'rowId is required.' }, headers);
      const existing = await db.getRow({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, rowId });
      const ao = body.ao && typeof body.ao === 'object' ? body.ao : {};
      const clean = { area: String(ao.area || '').trim().slice(0,80), type: String(ao.type || '').trim().slice(0,80), range: String(ao.range || '').trim().slice(0,80), number: String(ao.number || '').trim().slice(0,80) };
      const marker = '[[ADMIN_AO_DETAILS]]';
      const current = String(existing.admin_note || '');
      const note = current.replace(new RegExp('\\\\[\\\\[ADMIN_AO_DETAILS\\\\]\\\\][A-Za-z0-9+/=]*'), '').trim();
      const encoded = Buffer.from(JSON.stringify(clean), 'utf8').toString('base64');
      await db.updateRow({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, rowId, data: { admin_note: (note ? note + '\\n' : '') + marker + encoded } });
      return json(res, 200, { ok: true, ao: clean }, headers);
    }

    if (action === 'update_request') {
      const rowId = String(body.rowId || '').trim();
      const status = String(body.status || '').trim().toLowerCase();
      if (!rowId) return json(res, 400, { ok: false, message: 'rowId is required.' }, headers);
      if (!['accepted', 'rejected', 'pending', 'processing', 'completed'].includes(status)) return json(res, 400, { ok: false, message: 'Invalid status.' }, headers);
      const existing = await db.getRow({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, rowId });
      const rejectionReason = String(body.rejection_reason || '').trim().slice(0, 2000);
      if (status === 'rejected' && !rejectionReason) return json(res, 400, { ok: false, message: 'A rejection reason is required.' }, headers);

      const data = { status };
      const hasServiceCharge = body.service_charge !== undefined && body.service_charge !== null && body.service_charge !== '';
      const hasApplicationFee = body.application_fee !== undefined && body.application_fee !== null && body.application_fee !== '';
      const hasTotalAmount = body.total_amount !== undefined && body.total_amount !== null && body.total_amount !== '';
      for (const [field, value] of [['service_charge', body.service_charge], ['application_fee', body.application_fee], ['total_amount', body.total_amount]]) {
        if (value !== undefined && value !== null && value !== '') {
          const amount = Number(value);
          if (!Number.isFinite(amount) || amount < 0) return json(res, 400, { ok: false, message: field + ' must be a valid non-negative number.' }, headers);
          data[field] = amount;
        }
      }
      if (hasServiceCharge && hasApplicationFee && hasTotalAmount && Math.abs(Number(body.total_amount) - (Number(body.service_charge) + Number(body.application_fee))) > 0.01) {
        return json(res, 400, { ok: false, message: 'Total amount must equal service charge plus application fee.' }, headers);
      }
      if (body.payment_status !== undefined) {
        const paymentStatus = String(body.payment_status).trim().toLowerCase();
        if (!['pending', 'submitted', 'verified'].includes(paymentStatus)) return json(res, 400, { ok: false, message: 'Invalid payment status.' }, headers);
        if (paymentStatus === 'verified') {
          const utr = String(existing.transaction_id || '').trim();
          if (!utr) return json(res, 400, { ok: false, message: 'Cannot verify payment: customer UTR has not been submitted.' }, headers);
          data.utr_verified = true;
        } else data.utr_verified = false;
        data.payment_status = paymentStatus;
      }
      if (status === 'rejected') data.admin_note = rejectionReason;
      else if (body.admin_note !== undefined) data.admin_note = String(body.admin_note).slice(0, 2000);

      // Append-only status audit stored inside the existing admin_note field.
      // This avoids requiring a new Appwrite table/attribute and preserves AO metadata.
      if (String(existing.status || 'pending').toLowerCase() !== status) {
        const marker = '[[WORK_PROGRESS_HISTORY]]';
        const currentNote = String(data.admin_note !== undefined ? data.admin_note : existing.admin_note || '');
        const withoutHistory = currentNote.replace(/\\[\\[WORK_PROGRESS_HISTORY\\]\\][A-Za-z0-9+/=]*/g, '').trim();
        const historyMatch = String(existing.admin_note || '').match(/\\[\\[WORK_PROGRESS_HISTORY\\]\\]([A-Za-z0-9+/=]+)/);
        let history = [];
        if (historyMatch) { try { history = JSON.parse(Buffer.from(historyMatch[1], 'base64').toString('utf8')); } catch { history = []; } }
        if (!Array.isArray(history)) history = [];
        history.push({ from: String(existing.status || 'pending').toLowerCase(), to: status, at: new Date().toISOString(), note: status === 'rejected' ? rejectionReason : '' });
        history = history.slice(-60);
        const encodedHistory = Buffer.from(JSON.stringify(history), 'utf8').toString('base64');
        data.admin_note = (withoutHistory ? withoutHistory + '\\n' : '') + marker + encodedHistory;
      }

      const row = await db.updateRow({ databaseId: DATABASE_ID, tableId: REQUESTS_TABLE_ID, rowId, data });
      const emailLines = [];
      const oldStatus = String(existing.status || 'pending').toLowerCase();
      const newStatus = String(row.status || status).toLowerCase();
      if (oldStatus !== newStatus) {
        const labels = { pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', processing: 'Processing', completed: 'Completed' };
        emailLines.push('Application Status: ' + (labels[oldStatus] || oldStatus) + ' → ' + (labels[newStatus] || newStatus));
        if (newStatus === 'rejected') emailLines.push('Reason for Rejection: ' + rejectionReason);
      }
      const oldPayment = String(existing.payment_status || 'pending').toLowerCase();
      const newPayment = String(row.payment_status || oldPayment).toLowerCase();
      if (oldPayment !== newPayment) {
        const paymentLabels = { pending: 'Awaiting payment', submitted: 'Payment submitted; verification pending', verified: 'Payment verified' };
        emailLines.push('Payment Status: ' + (paymentLabels[oldPayment] || oldPayment) + ' → ' + (paymentLabels[newPayment] || newPayment));
      }
      const oldTotal = Number(existing.total_amount ?? existing.admin_amount ?? 0);
      const newTotal = Number(row.total_amount ?? row.admin_amount ?? 0);
      const amountChanged = (hasServiceCharge || hasApplicationFee || hasTotalAmount) &&
        (Number(existing.service_charge || 0) !== Number(row.service_charge || 0) ||
         Number(existing.application_fee || 0) !== Number(row.application_fee || 0) || oldTotal !== newTotal);
      if (amountChanged) {
        emailLines.push('Service Charge: ₹' + Number(row.service_charge || 0).toFixed(2));
        emailLines.push('Application Fee: ₹' + Number(row.application_fee || 0).toFixed(2));
        emailLines.push('Total Amount: ₹' + newTotal.toFixed(2));
      }
      let emailNotified = false;
      if (emailLines.length) {
        const subject = newStatus === 'rejected' && oldStatus !== 'rejected' ? 'ONE SERVICES: Application rejected' : 'ONE SERVICES: Application update';
        emailNotified = await sendCustomerUpdateEmail(db, { ...existing, ...row }, subject, emailLines, log);
      }
      return json(res, 200, { ok: true, row, emailNotified, emailAttempted: emailLines.length > 0 }, headers);
    }

    return json(res, 400, { ok: false, message: 'Unknown action.' }, headers);
  } catch (e) {
    const cause = e?.cause ? ` | cause=${e.cause.message || String(e.cause)} | causeCode=${e.cause.code || ''} | causeName=${e.cause.name || ''}` : '';
    const details = (e?.stack || e?.message || String(e)) + cause;
    log?.('ONE SERVICES Admin API error: ' + details);
    error?.('ONE SERVICES Admin API error: ' + details);
    const status = Number(e?.code) >= 400 && Number(e.code) < 600 ? Number(e.code) : 500;
    return json(res, status, {
      ok: false,
      message: e?.message || 'Request failed.',
      code: e?.code || status
    }, headers);
  }
};
