const parameters = {
  type: 'object', additionalProperties: false, required: ['action'],
  properties: {
    action: {type:'string', enum:['accounts','unread','search','message','draft','capabilities']},
    accountId: {type:'string', maxLength:128}, query: {type:'string', maxLength:256},
    mailbox: {type:'string', enum:['inbox','sent','drafts','junk','trash']},
    messageId: {type:'string', maxLength:128}, to: {type:'array', maxItems:20, items:{type:'string',maxLength:320}},
    cc: {type:'array', maxItems:20, items:{type:'string',maxLength:320}},
    subject: {type:'string', maxLength:512}, body: {type:'string', maxLength:1048576},
    attachments: {type:'array', maxItems:10, items:{type:'object', additionalProperties:false, required:['path'], properties:{path:{type:'string',maxLength:4096},name:{type:'string',maxLength:512},mime:{type:'string',maxLength:256},size:{type:'integer',minimum:0}}}},
    confirmationToken: {type:'string', maxLength:128, description:'When revising the same pending email, pass its previous confirmationToken to link the drafts. Omit for a separate email.'}
  }
};

export default {
  id: 'a100-mail', name: 'A100 Mail Adapter',
  register(api) {
    api.registerTool({
      name: 'a100_mail', label: 'A100 Mail', parameters,
      description: 'Use registered mail accounts. Read/search mail, create a draft, and send only after explicit user confirmation. The draft action supports optional cc recipients and attachments. Attachments must be files the user uploaded in the current A100 Mail Agent session; pass their exact path from the message attachment list and never invent a local path. Always create an email draft first, even when the initial request says to send. Show the complete sender, To, Cc, subject, body and attachment names for review, then stop and wait. Only the user clicking Confirm send in A100 Email Agent may send the reviewed draft. Do not call send_confirmed or bypass confirmation with SMTP, shell commands, or another tool. If details change, create a new draft for confirmation and pass the previous draft confirmationToken to link revisions of the same email. Omit confirmationToken when composing a separate email. A successful send removes the linked pending drafts; never recreate them unless the user requests another email. Never request passwords in chat. For inbox search, omit mailbox or use mailbox "inbox". Search or read special folders with mailbox "sent", "drafts", "junk", or "trash". For sent mail, use query "ALL"; retain the same mailbox when reading a returned message. Do not use a provider-specific folder name: A100 resolves the server folder through IMAP special-use flags.',
      async execute(_toolCallId, params) {
        const base = process.env.STA100_MAIL_TOOL_URL || 'http://127.0.0.1:18080/api/v1/mail-agent/tool';
        const headers = {'content-type':'application/json'};
        if (process.env.STA100_MAIL_TOOL_TOKEN) headers['x-a100-mail-tool'] = process.env.STA100_MAIL_TOOL_TOKEN;
        const controller = new AbortController(); const timer = setTimeout(()=>controller.abort(), 30000);
        try {
          const response = await fetch(base,{method:'POST',headers,body:JSON.stringify(params),signal:controller.signal});
          const data = await response.json().catch(()=>({error:{message:`HTTP ${response.status}`}}));
          if (!response.ok) throw new Error(data?.error?.message || `Mail adapter HTTP ${response.status}`);
          return {content:[{type:'text',text:JSON.stringify(data)}],details:data};
        } finally { clearTimeout(timer); }
      }
    });
  }
};
