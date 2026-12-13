(async () => {
    const anna = location.pathname.endsWith('/bill-details.html');
    if (!await Auth.require(anna ? 'anna' : 'client')) return;
    const params = new URLSearchParams(location.search);
    const billId = params.get('id');
    const apiPrefix = anna ? '/api/anna/bills' : '/api/bills';
    const status = document.querySelector('#status');
    const content = document.querySelector('#content');
    const versions = document.querySelector('#version-select');
    const money = value => Number(value).toLocaleString('en-US', {style: 'currency', currency: 'USD'});
    const labels = {
      base_charge: 'Installation',
      additional_material: 'Additional material',
      subfloor_repair: 'Subfloor repair',
      additional_labor: 'Additional labor',
      upgrade: 'Upgrade',
      discount: 'Discount',
      credit: 'Credit',
      other_charge: 'Other charge'
    };

    function cell(row, value, tag = 'td') {
      const c = document.createElement(tag);
      c.textContent = value ?? '—';
      if (tag === 'th')
        c.scope = 'row';
      row.appendChild(c);
      return c;
    }
    const pay = document.querySelector('#pay');
    pay?.addEventListener('submit', async event => {
      event.preventDefault();
      if (pay.hidden || sendingResponse || !confirm(
        `Pay ${money(pay.dataset.total)} with the selected demo card and settle this bill?`)) return;
      sendingResponse = true;
      const submit = pay.querySelector('button');
      submit.disabled = versions.disabled = true;
      const method = pay.elements.demo_card;
      const registered = method.disabled;
      method.disabled = true;
      let paid = false;
      try {
        const response = await fetch(`${apiPrefix}/${billId}/payments`, {
          method: 'POST',
          body: new URLSearchParams({
            bill_version_id: pay.dataset.version, amount: pay.dataset.total,
            confirmed: 'true', demo_card: method.value
          })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Payment failed.');
        paid = true;
      } catch (error) {
        document.querySelector('#pay-error').textContent = error.message;
      } finally {
        sendingResponse = false;
        method.disabled = registered;
        submit.disabled = versions.disabled = false;
      }
      if (paid) {
        await loadBill();
        if (!content.hidden) status.textContent = 'Demo payment recorded. This bill is paid.';
      }
    });

    // Load the current or selected historical version and refresh the version-specific controls.
    async function loadBill(version = '') {
      if (sendingResponse || sendingRevision || sendingPayment)
        return;

      if (anna) {
        paymentVersionId = revisionVersionId = null;
        paymentForm.hidden = revisionForm.hidden = true;
      }
      responseVersionId = null;
      responseForm.hidden = true;
      status.dataset.tone = '';
      content.hidden = true;
      versions.disabled = true;
      for (const id of ['summary', 'items', 'events'])
        document.querySelector('#' + id).replaceChildren();
      if (!/^[1-9]\d{0,9}$/.test(billId || '') || Number(billId) > 4294967295) {
        status.textContent = 'Choose a bill from the Bills section of your dashboard.';
        return;
      }
      status.textContent = 'Loading bill...';
      try {
        const query = version ? `?version=${encodeURIComponent(version)}` : '';
        const response = await fetch(`${apiPrefix}/${encodeURIComponent(billId)}${query}`, {cache: 'no-store'});
        let data;
        try {
          data = await response.json();
        } catch {
          throw new Error('Could not read the bill. Reload the page and try again.');
        }
        if (!response.ok)
          throw new Error(data.error || 'Could not load the bill.');
        const b = data.bill, v = data.version;
        document.querySelector('#bill-state')
          .textContent = {unpaid: 'Unpaid', disputed: 'Disputed', paid: 'Paid'}[b.status] || b.status;
        document.querySelector('#bill-state').dataset.state = b.status;
        document.querySelector('#bill-heading').textContent = `Bill #${b.bill_id}`;
        document.querySelector('#bill-address').textContent = b.service_address;
        document.querySelector('#overview-total').textContent = money(v.total_amount);

        for (const [label, value] of [
               ['Request', b.request_id], ['Accepted quote', b.accepted_quote_id],
               ['Bill issued', Auth.formatDate(b.issued_at)], ['Installation completed', Auth.formatDate(b.completed_date)],
               ['Agreed price', money(b.agreed_price)]]) {
          const row = document.createElement('tr');
          cell(row, label, 'th');
          cell(row, value);
          document.querySelector('#summary').appendChild(row);
        }
        const link = document.querySelector('#order-link');
        link.href = `/${anna ? 'anna-order' : 'order-details'}.html?id=${encodeURIComponent(b.order_id)}`;
        link.textContent = `View Order ${b.order_id}`;
        versions.replaceChildren();

        const latest = Number(v.version_number) === Number(data.versions[0].version_number);
        versions.parentElement.hidden = data.versions.length < 2;
        for (const [index, item] of data.versions.entries()) {
          const title = index === 0 ? 'Current bill' : Number(item.version_number) === 1 ?
            'Original bill' : 'Revision ' + (item.version_number - 1);
          versions.add(new Option(title + ' · ' + money(item.total_amount), String(item.version_number)));
        }
        versions.value = String(v.version_number);
        const url = new URL(location.href);
        if (latest) url.searchParams.delete('version');
        else url.searchParams.set('version', versions.value);
        history.replaceState(null, '', url);
        if (!latest) {
          document.querySelector('#bill-state').textContent = 'Earlier bill';
          document.querySelector('#bill-state').dataset.state = 'previous';
        }
        document.querySelector('#amount-label').textContent =
          !latest ? 'Earlier total' : b.status === 'paid' ? 'Paid' : 'Amount due';
        document.querySelector('#version-status').textContent = 'Issued ' + Auth.formatDate(v.created_at);
        configureResponse(data, latest);
        if (anna) {
          configureRevision(data, latest);
          configurePayment(data, latest);
        }
        for (const item of data.items) {
          const row = document.createElement('tr');
          const charge = cell(row, labels[item.item_type] || item.item_type);
          if (item.description) {
            const description = document.createElement('small');
            description.textContent = item.description;
            charge.append(description);
          }
          cell(row, money(item.line_amount)).className = 'number';
          document.querySelector('#items').appendChild(row);
        }
        document.querySelector('#items-status').textContent =
          data.items.length ? '' : 'No line items recorded for this bill.';
        document.querySelector('#total').textContent = money(v.total_amount);
        const payment = data.payment;

        if (pay) configureCard(b, v, latest, payment);
        document.querySelector('#payment-status').textContent = latest && payment ?
          'Payment #' + payment.payment_id + ' · ' + money(payment.amount_paid) + ' · ' +
          Auth.formatDate(payment.paid_at) : '';
        const events = document.querySelector('#events');
        document.querySelector('#discussion').hidden = !data.events.length;
        for (const event of data.events) {
          const entry = document.createElement('div');
          const meta = document.createElement('strong');
          const message = document.createElement('p');
          const type = {dispute: 'Dispute', reply: 'Reply', revision: 'Bill revised'}[event.event_type];
          const author = event.actor_role === 'anna' ? 'Anna' : 'Client';
          const reference = data.versions.length > 1 ?
            (Number(event.version_number) === 1 ? ' · Original bill' : ' · Revision ' + (event.version_number - 1)) : '';
          meta.textContent = [author, type, Auth.formatDate(event.created_at)].join(' · ') + reference;
          message.textContent = event.message;
          entry.append(meta, message);
          events.append(entry);
        }
        content.hidden = false;
        status.textContent = '';
      } catch (error) {
        status.textContent = error.message;
        status.dataset.tone = 'error';
      } finally {
        versions.disabled = false;
      }
    }

    // Dispute responses are sent against the version currently displayed.
    const responseForm = document.querySelector('#response-form');
    const responseMessage = document.querySelector('#response-message');
    const responseStatus = document.querySelector('#response-status');
    const sendResponse = document.querySelector('#send-response');
    let responseVersionId = null;
    let sendingResponse = false;
    document.querySelector('#response-title').textContent =
      anna ? 'Reply to the client' : 'Dispute a charge';
    sendResponse.textContent = anna ? 'Send reply' : 'Send dispute';
    function configureResponse(data, latest) {
      responseVersionId = null;
      const allowed = latest && data.bill.status !== 'paid' && (!anna || data.bill.status === 'disputed');
      responseForm.hidden = !allowed;
      if (allowed)
        responseVersionId = String(data.version.bill_version_id);

      responseForm.parentElement.hidden = !allowed;
      if (!anna && data.bill.status === 'disputed') {
        document.querySelector('#response-title').textContent = 'Add a message';
        document.querySelector('#response-help').textContent = 'Anna will see your message with the dispute.';
        sendResponse.textContent = 'Send message';
        return;
      }
      document.querySelector('#response-help').textContent = anna ?
        'The dispute stays open until you revise the bill or record payment.' :
        'Tell Anna which charge to review. Sending a message marks this bill as disputed.';
    }
    function configureCard(b, v, latest, payment) {
        pay.hidden = !latest || !!payment || b.status === 'paid';
        if (!pay.hidden) {
          pay.dataset.version = v.bill_version_id;
          pay.dataset.total = v.total_amount;
          pay.elements.demo_card.value = b.demo_card || '';
          pay.elements.demo_card.disabled = !!b.demo_card;
          pay.querySelector('button').textContent = 'Pay ' + money(v.total_amount);
          document.querySelector('#pay-error').textContent = '';
          document.querySelector('#pay-info').textContent =
            (b.demo_card ? 'Use your registered card.' : 'Your selected card will be saved for future payments.') +
            (b.status === 'disputed' ? ' Paying resolves your dispute on this bill.' : '');
        }
    }
    responseForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (sendingResponse || sendingRevision || sendingPayment || !responseVersionId)
        return;
      const message = responseMessage.value.trim();
      if (!message || message.length > 4000) {
        responseStatus.textContent = 'Enter a message of 1–4000 characters.';
        responseStatus.dataset.tone = 'error';
        return;
      }
      sendingResponse = true;
      sendResponse.disabled = true;
      versions.disabled = true;
      responseStatus.dataset.tone = '';
      responseStatus.textContent = 'Sending...';
      try {
        const result =
          await fetch(`${apiPrefix}/${encodeURIComponent(billId)}/${anna ? 'replies' : 'disputes'}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'X-Requested-With': anna ? 'anna-order-page' : 'quote-page'
            },
            body: new URLSearchParams({bill_version_id: responseVersionId, message}).toString()
          });
        let data;
        try {
          data = await result.json();
        } catch {
          throw new Error('Unexpected response. Reload the bill and check the messages before retrying.');
        }
        if (!result.ok)
          throw new Error(data.error || 'Could not send the message.');
        responseMessage.value = '';
        sendingResponse = false;
        await loadBill();

        if (!content.hidden) responseStatus.textContent = anna ? 'Reply sent.' : 'Message sent to Anna.';
      } catch (error) {
        responseStatus.textContent = error.message;
        responseStatus.dataset.tone = 'error';
      } finally {
        sendingResponse = false;
        sendResponse.disabled = false;
        versions.disabled = false;
      }
    });

    // Preview an adjustment and submit it as a new bill version.
    const revisionSection = document.querySelector('#revision-section');
    const revisionForm = document.querySelector('#revision-form');
    const revisionStatus = document.querySelector('#revision-status');
    const revisionConfirm = document.querySelector('#revision-confirm');
    const revisionButton = document.querySelector('#create-revision');
    const adjustmentType = document.querySelector('#adjustment-type');
    const adjustmentAmount = document.querySelector('#adjustment-amount');
    const adjustmentDescription = document.querySelector('#adjustment-description');
    const revisionReason = document.querySelector('#revision-reason');
    let revisionVersionId = null;
    let revisionTotal = '0.00';
    let sendingRevision = false;
    function previewRevision() {
      const amount = adjustmentAmount.value;
      const preview = document.querySelector('#revision-preview');
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
        preview.textContent = 'Enter an amount to preview the revised total.';
        return;
      }
      const cents = s => {
        const [w, f = ''] = String(s).split('.');
        return BigInt(w) * 100n + BigInt(f.padEnd(2, '0'));
      };
      const delta = cents(amount) * (['credit', 'discount'].includes(adjustmentType.value) ? -1n : 1n);
      const total = cents(revisionTotal) + delta;
      if (total < 0n || total > 999999999999n) {
        preview.textContent = 'The revised total is outside the allowed range.';
        return;
      }
      preview.textContent = `Current bill: ${money(revisionTotal)} · Adjustment: ${delta < 0n ? '−' : '+'}${
        money(amount)} · New total: ${money(Number(total) / 100)}`;
    }
    function configureRevision(data, latest) {
      revisionVersionId = null;
      revisionConfirm.checked = false;
      const allowed = anna && latest && data.bill.status !== 'paid' && !data.payment;
      revisionForm.hidden = !allowed;
      if (allowed) {
        revisionVersionId = String(data.version.bill_version_id);
        revisionTotal = String(data.version.total_amount);
        previewRevision();
      }

      revisionSection.hidden = !allowed;
      document.querySelector('#revision-help').textContent =
        'This adjustment keeps the existing charges and marks the revised bill as unpaid.';
    }
    for (const input of [adjustmentType, adjustmentAmount, adjustmentDescription, revisionReason]) {
      input?.addEventListener('input', () => {
        revisionConfirm.checked = false;
        previewRevision();
      });
    }
    revisionForm?.addEventListener('submit', async event => {
      event.preventDefault();
      if (!anna || sendingRevision || sendingResponse || sendingPayment || !revisionVersionId)
        return;
      if (!revisionConfirm.checked || !revisionForm.reportValidity())
        return;
      sendingRevision = true;
      revisionButton.disabled = true;
      sendResponse.disabled = true;
      versions.disabled = true;
      revisionStatus.textContent = 'Issuing revised bill…';
      revisionStatus.dataset.tone = '';
      try {
        const response = await fetch(`/api/anna/bills/${encodeURIComponent(billId)}/revisions`, {
          method: 'POST',
          headers: {'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'anna-order-page'},
          body: new URLSearchParams({
                  bill_version_id: revisionVersionId,
                  item_type: adjustmentType.value,
                  amount: adjustmentAmount.value,
                  description: adjustmentDescription.value.trim(),
                  reason: revisionReason.value.trim(),
                  confirmed: 'true'
                }).toString()
        });
        let data;
        try {
          data = await response.json();
        } catch {
          throw new Error('Unexpected response. Reload the bill and check its history before retrying.');
        }
        if (!response.ok)
          throw new Error(data.error || 'Could not create the revised bill.');
        adjustmentAmount.value = '';
        adjustmentDescription.value = '';
        revisionReason.value = '';
        revisionConfirm.checked = false;
        sendingRevision = false;
        responseStatus.textContent = '';
        await loadBill();

        revisionSection.open = false;
        if (!content.hidden) status.textContent = 'Revised bill issued.';
        status.scrollIntoView({block: 'nearest'});
      } catch (error) {
        revisionStatus.textContent = error.message;
        revisionStatus.dataset.tone = 'error';
      } finally {
        sendingRevision = false;
        revisionButton.disabled = false;
        sendResponse.disabled = false;
        versions.disabled = false;
      }
    });

    // Record a settlement already received for the current bill version.
    const paymentSection = document.querySelector('#record-payment-section');
    const paymentForm = document.querySelector('#record-payment-form');
    const paymentFeedback = document.querySelector('#record-payment-status');
    const paymentButton = document.querySelector('#record-payment-button');
    const paymentConfirm = document.querySelector('#payment-confirm');
    const receivedAmount = document.querySelector('#received-amount');
    const paymentResolution = document.querySelector('#payment-resolution');
    let paymentVersionId = null;
    let paymentTotal = '0.00';
    let sendingPayment = false;
    function configurePayment(data, latest) {
      paymentVersionId = null;
      paymentConfirm.checked = false;
      const allowed = anna && latest && ['unpaid', 'disputed'].includes(data.bill.status) && !data.payment;
      paymentForm.hidden = !allowed;
      const disputed = data.bill.status === 'disputed';
      document.querySelector('#payment-resolution-row').hidden = !disputed;
      paymentResolution.required = allowed && disputed;
      if (allowed) {
        paymentVersionId = String(data.version.bill_version_id);
        paymentTotal = String(data.version.total_amount);
      }

      paymentSection.hidden = !allowed;
      document.querySelector('#record-payment-help').textContent = 'Use this for payments received outside the website.';
      document.querySelector('#payment-due').textContent = 'Amount due ' + money(paymentTotal);
      const zero = Number(data.version.total_amount) === 0;
      paymentButton.textContent = zero ? 'Close bill' : 'Record payment';
      document.querySelector('#payment-confirm-label').textContent = zero ?
        'The client accepted the zero balance.' :
        'The client accepted the bill and paid in full.';
    }
    for (const input of [receivedAmount, paymentResolution])
      input?.addEventListener('input', () => {
        paymentConfirm.checked = false;
      });
    paymentForm?.addEventListener('submit', async event => {
      event.preventDefault();
      if (!anna || sendingPayment || sendingRevision || sendingResponse || !paymentVersionId)
        return;
      if (!paymentConfirm.checked || !paymentForm.reportValidity())
        return;
      const amount = receivedAmount.value;
      const cents = s => {
        const [w, f = ''] = String(s).split('.');
        return BigInt(w) * 100n + BigInt(f.padEnd(2, '0'));
      };
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || cents(amount) !== cents(paymentTotal)) {
        paymentFeedback.textContent = `Enter the full current total of ${
          money(paymentTotal)}. Partial payments and overpayments are not supported.`;
        paymentFeedback.dataset.tone = 'error';
        return;
      }
      sendingPayment = true;
      paymentButton.disabled = true;
      revisionButton.disabled = true;
      sendResponse.disabled = true;
      versions.disabled = true;
      paymentFeedback.textContent = 'Recording payment…';
      paymentFeedback.dataset.tone = '';
      try {
        const response = await fetch(`/api/anna/bills/${encodeURIComponent(billId)}/payments`, {
          method: 'POST',
          headers: {'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'anna-order-page'},
          body: new URLSearchParams({
                  bill_version_id: paymentVersionId,
                  amount,
                  confirmed: 'true',
                  resolution: paymentResolution.value.trim()
                }).toString()
        });
        let data;
        try {
          data = await response.json();
        } catch {
          throw new Error('Unexpected response. Reload the bill and check the payment before retrying.');
        }
        if (!response.ok)
          throw new Error(data.error || 'Could not record settlement.');
        receivedAmount.value = '';
        paymentResolution.value = '';
        paymentConfirm.checked = false;
        sendingPayment = false;
        responseStatus.textContent = '';
        revisionStatus.textContent = '';
        await loadBill();

        if (!content.hidden) status.textContent = 'Payment recorded.';
        status.scrollIntoView({block: 'nearest'});
      } catch (error) {
        paymentFeedback.textContent = error.message;
        paymentFeedback.dataset.tone = 'error';
      } finally {
        sendingPayment = false;
        paymentButton.disabled = false;
        revisionButton.disabled = false;
        sendResponse.disabled = false;
        versions.disabled = false;
      }
    });

    versions.addEventListener('change', () => {
      responseStatus.textContent = '';

      if (anna) {
        revisionStatus.textContent = paymentFeedback.textContent = '';
        revisionSection.open = paymentSection.open = false;
        revisionForm.reset();
        paymentForm.reset();
      }
      responseForm.reset();
      loadBill(versions.value);
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) loadBill(versions.value);
    });
    loadBill(params.get('version') || '');
})();
