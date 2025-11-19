const redis = require('redis');

class RedisClient {
    constructor() {
        this.client = redis.createClient({
            socket: {
                host: 'localhost',
                port: 6379
            }
        });
        
        this.connected = false;
        this.client.on('error', (err) => {
            console.log('Redis Client Error:', err.message);
            console.log('Работаем в режиме in-memory (без Redis)');
        });
        this.client.on('connect', () => {
            console.log('Connected to Redis');
            this.connected = true;
        });
        
        // Подключаемся асинхронно, но не блокируем старт
        this.connect().catch(() => {
            console.log('⚠️ Redis недоступен, используем только in-memory хранилище');
        });
    }

    async connect() {
        try {
            await this.client.connect();
            this.connected = true;
        } catch (error) {
            this.connected = false;
        }
    }

    async set(key, value) {
        if (!this.connected) return;
        try {
            await this.client.set(key, JSON.stringify(value));
        } catch (err) {
            console.log('Redis set error:', err.message);
        }
    }

    async get(key) {
        if (!this.connected) return null;
        try {
            const data = await this.client.get(key);
            return data ? JSON.parse(data) : null;
        } catch (err) {
            console.log('Redis get error:', err.message);
            return null;
        }
    }

    async hSet(key, field, value) {
        if (!this.connected) return;
        try {
            await this.client.hSet(key, field, JSON.stringify(value));
        } catch (err) {
            console.log('Redis hSet error:', err.message);
        }
    }

    async hGet(key, field) {
        if (!this.connected) return null;
        try {
            const data = await this.client.hGet(key, field);
            return data ? JSON.parse(data) : null;
        } catch (err) {
            console.log('Redis hGet error:', err.message);
            return null;
        }
    }

    async hGetAll(key) {
        if (!this.connected) return {};
        try {
            const data = await this.client.hGetAll(key);
            const result = {};
            for (const [field, value] of Object.entries(data)) {
                result[field] = JSON.parse(value);
            }
            return result;
        } catch (err) {
            console.log('Redis hGetAll error:', err.message);
            return {};
        }
    }

    async del(key) {
        if (!this.connected) return;
        try {
            await this.client.del(key);
        } catch (err) {
            console.log('Redis del error:', err.message);
        }
    }

    async sadd(key, member) {
        if (!this.connected) return;
        try {
            await this.client.sAdd(key, member);
        } catch (err) {
            console.log('Redis sadd error:', err.message);
        }
    }

    async smembers(key) {
        if (!this.connected) return [];
        try {
            return await this.client.sMembers(key);
        } catch (err) {
            console.log('Redis smembers error:', err.message);
            return [];
        }
    }

    async srem(key, member) {
        if (!this.connected) return;
        try {
            await this.client.sRem(key, member);
        } catch (err) {
            console.log('Redis srem error:', err.message);
        }
    }

    async publish(channel, message) {
        if (!this.connected) return;
        try {
            await this.client.publish(channel, JSON.stringify(message));
        } catch (err) {
            console.log('Redis publish error:', err.message);
        }
    }

    async subscribe(channel, callback) {
        if (!this.connected) return null;
        try {
            const subscriber = this.client.duplicate();
            await subscriber.connect();
            await subscriber.subscribe(channel, (message) => {
                callback(JSON.parse(message));
            });
            return subscriber;
        } catch (err) {
            console.log('Redis subscribe error:', err.message);
            return null;
        }
    }
}

module.exports = new RedisClient();