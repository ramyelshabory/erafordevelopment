(function () {
  var WHATSAPP = '201098888212', EMAIL = 'support@eradevelopment.net';
  var form = document.getElementById('pform'), msg = document.getElementById('okmsg');
  var rows = [['org', 'المؤسسة'], ['sector', 'القطاع'], ['service', 'الخدمة'], ['count', 'عدد المستفيدين'], ['name', 'المسؤول'], ['email', 'البريد'], ['phone', 'الهاتف'], ['details', 'التفاصيل']];
  var program = (new URLSearchParams(location.search).get('program') || '').slice(0, 200);
  if (program) { form.elements.details.value = 'أرغب في معرفة سعر برنامج: ' + program; form.elements.service.selectedIndex = 1; }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var mail = e.submitter && e.submitter.value === 'mail';
    var text = 'طلب عرض مؤسسي من موقع إيرا\n\n' + rows.map(function (r) {
      var v = form.elements[r[0]].value.trim(); return v ? r[1] + ': ' + v : '';
    }).filter(Boolean).join('\n');
    // البيانات تبقى في النموذج عمدًا حتى لا تضيع إذا لم يفتح التطبيق
    if (mail) location.href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent('طلب عرض مؤسسي - ' + form.elements.org.value.trim()) + '&body=' + encodeURIComponent(text);
    else if (!window.open('https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(text), '_blank')) location.href = 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(text);
    msg.textContent = 'جهّزنا الرسالة. اضغطوا «إرسال» داخل ' + (mail ? 'برنامج البريد' : 'واتساب') + ' ليصلنا طلبكم. إذا لم يفتح، راسلونا على ' + EMAIL + '.';
    msg.style.display = 'block';
  });
})();
