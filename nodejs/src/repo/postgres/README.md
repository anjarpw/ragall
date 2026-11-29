
table anchors
    id: PK
    sourceTypeKey
    sourceKey 
    sourceHash 
    enrichedSource NULLABLE
    UNIQUE(sourceTypeKey, sourceKey), one source key is one anchor; the source text itself is loaded through ExternalSourceRepo
    
table vector_anchors 
    anchor_id: PK,FK 1-to-1
    vector 

table bm25_anchors
    anchor_id: Composite-PK,FK
    keyword: Composite-PK
    count

table metadata_anchors
    anchor_id: Composite-PK,FK
    key: Composite-PK
    value: Composite-PK

table graph_vertex_anchors
    from_anchor_id: FK
    to_anchor_id: FK
    vertexId: PK
    tag
    weight
    description
    descriptionVector
    UNIQUE(from_anchor_id, to_anchor_id, tag), a pair of nodes may have more than 1 connection, distinct by tag

    
