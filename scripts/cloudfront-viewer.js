// publicdatadepot.com: www goes to the bare domain, and a folder serves its
// index.html (the S3 REST origin has no index documents of its own).
// Publish: aws cloudfront update-function --name publicdatadepot-viewer ... then publish-function.
function handler(event) {
  var req = event.request;
  var host = req.headers.host && req.headers.host.value;
  if (host && host.indexOf('www.') === 0) {
    return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: 'https://' + host.slice(4) + req.uri } } };
  }
  if (req.uri.endsWith('/')) req.uri += 'index.html';
  else if (req.uri.split('/').pop().indexOf('.') === -1) {
    return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: req.uri + '/' } } };
  }
  return req;
}
