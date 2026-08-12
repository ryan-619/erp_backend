export const crudFactory = (schema, modelName) => {
  const getModel = (db) => {
    try {
      return db.model(modelName);
    } catch {
      schema.set('autoIndex', true);
      return db.model(modelName, schema);
    }
  };


  const getSimpleUniqueFields = () => {
    const fields = [];
    schema.eachPath((pathName, schemaType) => {
      if (schemaType.options && schemaType.options.unique) {
        fields.push(pathName);
      }
    });
    return fields;
  };

  const getCompoundUniqueIndexes = () => {
    return (schema._indexes || []).filter(([fields, options]) => options && options.unique);
  };

  const checkSimpleUnique = async (Model, body, excludeId = null) => {
    const uniqueFields = getSimpleUniqueFields();
    for (const field of uniqueFields) {
      if (body[field] !== undefined && body[field] !== null && body[field] !== '') {
        const query = { [field]: body[field] };
        if (excludeId) query._id = { $ne: excludeId };
        const existing = await Model.findOne(query);
        if (existing) {
          return {
            isDuplicate: true,
            message: `'${body[field]}' already exists. ${field} must be unique.`
          };
        }
      }
    }
    return { isDuplicate: false };
  };

  const checkCompoundUnique = async (Model, body, excludeId = null) => {
    const compoundIndexes = getCompoundUniqueIndexes();
    for (const [indexFields] of compoundIndexes) {
      const fields = Object.keys(indexFields);

      const allPresent = fields.every(f => body[f] !== undefined && body[f] !== null && body[f] !== '');
      if (!allPresent) continue;

      const query = {};
      fields.forEach(f => { query[f] = body[f]; });
      if (excludeId) query._id = { $ne: excludeId };

      const existing = await Model.findOne(query);
      if (existing) {
        if (fields.includes('roll_number') && body.class_name) {
          return {
            isDuplicate: true,
            message: `Roll number '${body.roll_number}' already exists in ${body.class_name}`
          };
        }
        if (fields.includes('email') && body.class_name) {
          return {
            isDuplicate: true,
            message: `Email '${body.email}' already exists in ${body.class_name}`
          };
        }
        if (fields.includes('mobile') && body.class_name) {
          return {
            isDuplicate: true,
            message: `Mobile '${body.mobile}' already exists in ${body.class_name}`
          };
        }
        const valueStr = fields.map(f => `${f}: '${body[f]}'`).join(', ');
        return {
          isDuplicate: true,
          message: `Duplicate entry — ${valueStr} already exists`
        };
      }
    }
    return { isDuplicate: false };
  };

  const formatDuplicateError = (err) => {
    const keyValue = err.keyValue || {};
    const fields   = Object.keys(keyValue);

    if (fields.includes('roll_number') && keyValue.class_name) {
      return `Roll number '${keyValue.roll_number}' already exists in ${keyValue.class_name}`;
    }
    if (fields.includes('email') && keyValue.class_name) {
      return `Email '${keyValue.email}' already exists in ${keyValue.class_name}`;
    }
    if (fields.includes('mobile') && keyValue.class_name) {
      return `Mobile '${keyValue.mobile}' already exists in ${keyValue.class_name}`;
    }
    if (fields.includes('class_name')) {
      return `Class '${keyValue.class_name}' already exists`;
    }
    if (fields.includes('email')) {
      return `Email '${keyValue.email}' already exists`;
    }

    const valueStr = fields.map(f => `${f}: '${keyValue[f]}'`).join(', ');
    return `Duplicate entry — ${valueStr} already exists`;
  };

  return {

    getAll: async (req, res) => {
      try {
        const Model = getModel(req.tenant.db);
        const page  = Math.max(1, parseInt(req.query.page)  || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 25));
        const skip  = (page - 1) * limit;

        const [total, data] = await Promise.all([
          Model.countDocuments(),
          Model.find().sort({ createdAt: -1 }).skip(skip).limit(limit)
        ]);

        const totalPages = Math.ceil(total / limit);

        res.json({
          success: true,
          data,
          pagination: {
            total,
            page,
            limit,
            totalPages,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1,
          }
        });
      } catch (err) {
        res.status(500).json({ success: false, message: err.message });
      }
    },

    getById: async (req, res) => {
      try {
        const Model = getModel(req.tenant.db);
        const data  = await Model.findById(req.params.id);
        if (!data) return res.status(404).json({ success: false, message: `${modelName} not found` });
        res.json({ success: true, data });
      } catch (err) {
       
        if (err.name === 'CastError') {
          return res.status(400).json({ success: false, message: 'Invalid ID format' });
        }
        res.status(500).json({ success: false, message: err.message });
      }
    },

    create: async (req, res) => {
      try {
        const Model = getModel(req.tenant.db);

        const simpleCheck = await checkSimpleUnique(Model, req.body);
        if (simpleCheck.isDuplicate) {
          return res.status(409).json({ success: false, message: simpleCheck.message });
        }

        const compoundCheck = await checkCompoundUnique(Model, req.body);
        if (compoundCheck.isDuplicate) {
          return res.status(409).json({ success: false, message: compoundCheck.message });
        }

        const data = await Model.create(req.body);
        res.status(201).json({
          success: true,
          message: `${modelName} created successfully`,
          data
        });
      } catch (err) {

        if (err.code === 11000) {
          return res.status(409).json({
            success: false,
            message: formatDuplicateError(err)
          });
        }

        if (err.name === 'ValidationError') {
          const messages = Object.values(err.errors).map(e => e.message);
          return res.status(400).json({ success: false, message: messages.join(', ') });
        }
        res.status(500).json({ success: false, message: err.message });
      }
    },

    update: async (req, res) => {
      try {
        const Model = getModel(req.tenant.db);

        const simpleCheck = await checkSimpleUnique(Model, req.body, req.params.id);
        if (simpleCheck.isDuplicate) {
          return res.status(409).json({ success: false, message: simpleCheck.message });
        }

        const compoundCheck = await checkCompoundUnique(Model, req.body, req.params.id);
        if (compoundCheck.isDuplicate) {
          return res.status(409).json({ success: false, message: compoundCheck.message });
        }

        const data = await Model.findByIdAndUpdate(
          req.params.id, req.body, { new: true, runValidators: true }
        );
        if (!data) return res.status(404).json({ success: false, message: `${modelName} not found` });
        res.json({ success: true, message: `${modelName} updated successfully`, data });
      } catch (err) {
        if (err.code === 11000) {
          return res.status(409).json({
            success: false,
            message: formatDuplicateError(err)
          });
        }
        if (err.name === 'ValidationError') {
          const messages = Object.values(err.errors).map(e => e.message);
          return res.status(400).json({ success: false, message: messages.join(', ') });
        }
        if (err.name === 'CastError') {
          return res.status(400).json({ success: false, message: 'Invalid ID format' });
        }
        res.status(500).json({ success: false, message: err.message });
      }
    },

    delete: async (req, res) => {
      try {
        const Model = getModel(req.tenant.db);
        const data  = await Model.findByIdAndDelete(req.params.id);
        if (!data) return res.status(404).json({ success: false, message: `${modelName} not found` });
        res.json({ success: true, message: `${modelName} deleted successfully` });
      } catch (err) {
        if (err.name === 'CastError') {
          return res.status(400).json({ success: false, message: 'Invalid ID format' });
        }
        res.status(500).json({ success: false, message: err.message });
      }
    },
  };
};