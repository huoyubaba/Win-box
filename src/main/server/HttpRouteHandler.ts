import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * 路由中间件抽象端口 (DIP 端口)：解耦 LocalProxyServer 对具体上层协议服务的直接依赖
 */
export interface HttpRouteHandler {
  matches(pathname: string): boolean;
  handle(url: URL, req: IncomingMessage, res: ServerResponse): Promise<void> | void;
}
