import type { IDataObject, IExecuteFunctions, IHttpRequestMethods } from 'n8n-workflow';

import { idempotencyKey, type KeyMode } from './idempotency';
import type { NewerRequest } from './newer';
import { apiRequest, apiRequestItems, apiRequestList } from './transport';
import { toId, toOptionalId } from './values';

interface Extra {
	qs?: IDataObject;
	body?: IDataObject;
	key?: KeyMode;
	needsNewerPms?: boolean;
}

/** One operation on one item: reads its fields and talks to the PMS. */
export class Call {
	constructor(
		private readonly context: IExecuteFunctions,
		private readonly itemIndex: number,
		private readonly usedKeys: Map<string, number>,
	) {}

	value<T = string>(name: string): T {
		return this.context.getNodeParameter(name, this.itemIndex) as T;
	}

	/** A collection field ("Filters", "Additional Fields", "Options"). */
	group(name: string): IDataObject {
		return this.context.getNodeParameter(name, this.itemIndex, {}) as IDataObject;
	}

	private locator(name: string): unknown {
		return this.context.getNodeParameter(name, this.itemIndex, '', { extractValue: true });
	}

	id(name: string, label: string): string {
		return toId(this.locator(name), label);
	}

	/** Left empty, the PMS uses the only property the connection reaches. */
	propertyId(): string | undefined {
		return toOptionalId(this.locator('propertyId'), 'Property');
	}

	/** GET and DELETE take the property in the address, every other write in the body. */
	async send(method: IHttpRequestMethods, path: string, extra: Extra = {}): Promise<IDataObject> {
		return await apiRequest(this.context, {
			method,
			path,
			qs: extra.qs,
			body: extra.body,
			itemIndex: this.itemIndex,
			needsNewerPms: extra.needsNewerPms,
			idempotencyKey: extra.key
				? idempotencyKey(this.context, extra.key, this.itemIndex, this.usedKeys)
				: undefined,
		});
	}

	async sendNewer(request: NewerRequest, key: KeyMode): Promise<IDataObject> {
		return await this.send('POST', request.path, { body: request.body, key, needsNewerPms: true });
	}

	async list(path: string, qs: IDataObject = {}): Promise<IDataObject[]> {
		return await apiRequestList(this.context, {
			method: 'GET',
			path,
			qs,
			itemIndex: this.itemIndex,
		});
	}

	/** Reads "Return All" and "Limit". */
	async pages(path: string, qs: IDataObject, maxPageSize?: number): Promise<IDataObject[]> {
		const limit = this.value<boolean>('returnAll') ? undefined : this.value<number>('limit');
		return await apiRequestItems(
			this.context,
			{ method: 'GET', path, qs, itemIndex: this.itemIndex },
			limit,
			maxPageSize,
		);
	}
}

export type Handler = (call: Call) => Promise<IDataObject | IDataObject[]>;

export type Handlers = Record<string, Handler>;
