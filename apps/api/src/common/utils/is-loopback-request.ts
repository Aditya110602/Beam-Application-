import { Request } from 'express';

export function isLoopbackRequest(request: Pick<Request, 'ip' | 'socket'>): boolean {
  const address = (request.ip ?? request.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  return address === '127.0.0.1' || address === '::1';
}
